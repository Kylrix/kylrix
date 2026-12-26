package app

import (
	"bytes"
	"context"
	"crypto"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/elliptic"
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha1"
	"crypto/sha256"
	"crypto/sha512"
	"crypto/subtle"
	"encoding/base32"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"math/big"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/argon2"
	"golang.org/x/crypto/pbkdf2"

	"github.com/kylrix/kylrix/apps/server/internal/id"
)

const passkeyChallengeTTL = 5 * time.Minute

func passkeySecretValue() string {
	if value := strings.TrimSpace(os.Getenv("BETTER_AUTH_SECRET")); value != "" {
		return value
	}
	if value := strings.TrimSpace(os.Getenv("APPWRITE_API")); value != "" {
		return value
	}
	if strings.EqualFold(strings.TrimSpace(os.Getenv("NODE_ENV")), "production") {
		return ""
	}
	return "secret-key-fallback-dev-only"
}

func decodeBase64Loose(value string) ([]byte, error) {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return nil, errors.New("empty base64")
	}
	trimmed = strings.TrimRight(trimmed, "=")
	if strings.ContainsAny(trimmed, "-_") {
		return base64.RawURLEncoding.DecodeString(trimmed)
	}
	return base64.RawStdEncoding.DecodeString(trimmed)
}

func createChallengeTokenGo(challenge string, expiresAt int64) string {
	encoded, _ := json.Marshal(map[string]any{"c": challenge, "e": expiresAt})
	payload := base64.RawURLEncoding.EncodeToString(encoded)
	mac := hmac.New(sha256.New, []byte(passkeySecretValue()))
	mac.Write([]byte(payload))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return payload + "." + sig
}

func verifyChallengeTokenGo(token string) (challenge string, expiresAt int64, expired bool, ok bool) {
	parts := strings.Split(strings.TrimSpace(token), ".")
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return "", 0, false, false
	}
	secret := passkeySecretValue()
	if secret == "" {
		return "", 0, false, false
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(parts[0]))
	expected := mac.Sum(nil)
	actual, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil || subtle.ConstantTimeCompare(expected, actual) != 1 {
		return "", 0, false, false
	}
	payloadRaw, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return "", 0, false, false
	}
	var payload struct {
		C string `json:"c"`
		E int64  `json:"e"`
	}
	if err := json.Unmarshal(payloadRaw, &payload); err != nil || payload.C == "" || payload.E <= 0 {
		return "", 0, false, false
	}
	if time.Now().UnixMilli() > payload.E {
		return "", payload.E, true, false
	}
	return payload.C, payload.E, false, true
}

func (a *App) burnPasskeyChallenge(ctx context.Context, scope, userID, sessionID, challengeToken, challenge string, expiresAt int64) bool {
	// Consume atomically via the challenge id hash so a replay cannot pass.
	challengeID := "pkchal_" + hashHex(challengeToken)
	tag, err := a.DB.Exec(ctx, `
		INSERT INTO passkey_challenges (id, scope, user_id, session_id, challenge, expires_at)
		VALUES ($1,$2,$3,$4,$5,$6)
		ON CONFLICT (id) DO NOTHING`,
		challengeID, scope, nullableString(userID), nullableString(sessionID), challenge, time.UnixMilli(expiresAt))
	if err != nil {
		return false
	}
	return tag.RowsAffected() > 0
}

// Minimal CBOR decoder for COSE keys and WebAuthn attestation objects.
type cborDecoder struct {
	data []byte
	pos  int
}

func (d *cborDecoder) remaining() int { return len(d.data) - d.pos }

func (d *cborDecoder) readByte() (byte, error) {
	if d.pos >= len(d.data) {
		return 0, errors.New("cbor: unexpected end")
	}
	b := d.data[d.pos]
	d.pos++
	return b, nil
}

func (d *cborDecoder) readN(n int) ([]byte, error) {
	if n < 0 || d.pos+n > len(d.data) {
		return nil, errors.New("cbor: unexpected end")
	}
	out := d.data[d.pos : d.pos+n]
	d.pos += n
	return out, nil
}

func (d *cborDecoder) readUint(ai byte) (uint64, error) {
	switch {
	case ai < 24:
		return uint64(ai), nil
	case ai == 24:
		b, err := d.readByte()
		return uint64(b), err
	case ai == 25:
		raw, err := d.readN(2)
		if err != nil {
			return 0, err
		}
		return uint64(binary.BigEndian.Uint16(raw)), nil
	case ai == 26:
		raw, err := d.readN(4)
		if err != nil {
			return 0, err
		}
		return uint64(binary.BigEndian.Uint32(raw)), nil
	case ai == 27:
		raw, err := d.readN(8)
		if err != nil {
			return 0, err
		}
		return binary.BigEndian.Uint64(raw), nil
	}
	return 0, errors.New("cbor: unsupported additional info")
}

func (d *cborDecoder) decode(depth int) (any, error) {
	if depth > 16 {
		return nil, errors.New("cbor: nesting too deep")
	}
	initial, err := d.readByte()
	if err != nil {
		return nil, err
	}
	major := initial >> 5
	ai := initial & 0x1f
	if major == 7 {
		switch ai {
		case 20:
			return false, nil
		case 21:
			return true, nil
		case 22, 23:
			return nil, nil
		case 26:
			raw, err := d.readN(4)
			if err != nil {
				return nil, err
			}
			return float64(mathFloat32(raw)), nil
		case 27:
			raw, err := d.readN(8)
			if err != nil {
				return nil, err
			}
			return mathFloat64(raw), nil
		default:
			return nil, fmt.Errorf("cbor: unsupported simple value %d", ai)
		}
	}
	count, err := d.readUint(ai)
	if err != nil {
		return nil, err
	}
	switch major {
	case 0:
		return int64(count), nil
	case 1:
		return -1 - int64(count), nil
	case 2:
		raw, err := d.readN(int(count))
		if err != nil {
			return nil, err
		}
		out := make([]byte, len(raw))
		copy(out, raw)
		return out, nil
	case 3:
		raw, err := d.readN(int(count))
		if err != nil {
			return nil, err
		}
		return string(raw), nil
	case 4:
		out := make([]any, 0, int(count))
		for i := 0; i < int(count); i++ {
			item, err := d.decode(depth + 1)
			if err != nil {
				return nil, err
			}
			out = append(out, item)
		}
		return out, nil
	case 5:
		out := map[any]any{}
		for i := 0; i < int(count); i++ {
			key, err := d.decode(depth + 1)
			if err != nil {
				return nil, err
			}
			value, err := d.decode(depth + 1)
			if err != nil {
				return nil, err
			}
			switch k := key.(type) {
			case int64:
				out[k] = value
			case string:
				out[k] = value
			}
		}
		return out, nil
	}
	return nil, fmt.Errorf("cbor: unsupported major type %d", major)
}

func mathFloat32(raw []byte) float32 {
	return math.Float32frombits(binary.BigEndian.Uint32(raw))
}

func mathFloat64(raw []byte) float64 {
	return math.Float64frombits(binary.BigEndian.Uint64(raw))
}

func decodeCBOR(data []byte) (any, int, error) {
	d := &cborDecoder{data: data}
	value, err := d.decode(0)
	if err != nil {
		return nil, 0, err
	}
	return value, d.pos, nil
}

func int64Field(m map[any]any, key int64) (int64, bool) {
	value, ok := m[key]
	if !ok {
		return 0, false
	}
	switch v := value.(type) {
	case int64:
		return v, true
	case int:
		return int64(v), true
	}
	return 0, false
}

func bytesField(m map[any]any, key int64) ([]byte, bool) {
	value, ok := m[key]
	if !ok {
		return nil, false
	}
	b, ok := value.([]byte)
	return b, ok
}

func cosePublicKey(raw []byte) (crypto.PublicKey, int64, error) {
	decoded, _, err := decodeCBOR(raw)
	if err != nil {
		return nil, 0, err
	}
	m, ok := decoded.(map[any]any)
	if !ok {
		return nil, 0, errors.New("COSE key is not a map")
	}
	kty, _ := int64Field(m, 1)
	alg, _ := int64Field(m, 3)
	switch kty {
	case 2:
		crv, _ := int64Field(m, -1)
		if crv != 1 {
			return nil, alg, errors.New("unsupported EC curve")
		}
		x, okX := bytesField(m, -2)
		y, okY := bytesField(m, -3)
		if !okX || !okY {
			return nil, alg, errors.New("missing EC coordinates")
		}
		pub := &ecdsa.PublicKey{Curve: elliptic.P256(), X: new(big.Int).SetBytes(x), Y: new(big.Int).SetBytes(y)}
		if !pub.Curve.IsOnCurve(pub.X, pub.Y) {
			return nil, alg, errors.New("EC point is not on curve")
		}
		return pub, alg, nil
	case 1:
		crv, _ := int64Field(m, -1)
		x, okX := bytesField(m, -2)
		if crv != 6 || !okX || len(x) != ed25519.PublicKeySize {
			return nil, alg, errors.New("unsupported OKP key")
		}
		return ed25519.PublicKey(x), alg, nil
	case 3:
		nBytes, okN := bytesField(m, -1)
		eBytes, okE := bytesField(m, -2)
		if !okN || !okE {
			return nil, alg, errors.New("missing RSA key fields")
		}
		e := int(new(big.Int).SetBytes(eBytes).Int64())
		return &rsa.PublicKey{N: new(big.Int).SetBytes(nBytes), E: e}, alg, nil
	}
	return nil, alg, errors.New("unsupported COSE key type")
}

func verifySignatureWithKey(pub crypto.PublicKey, alg int64, message, signature []byte) error {
	switch key := pub.(type) {
	case *ecdsa.PublicKey:
		if alg != 0 && alg != -7 {
			return errors.New("key algorithm mismatch")
		}
		digest := sha256.Sum256(message)
		if !ecdsa.VerifyASN1(key, digest[:], signature) {
			return errors.New("ECDSA signature verification failed")
		}
		return nil
	case ed25519.PublicKey:
		if alg != 0 && alg != -8 {
			return errors.New("key algorithm mismatch")
		}
		if !ed25519.Verify(key, message, signature) {
			return errors.New("Ed25519 signature verification failed")
		}
		return nil
	case *rsa.PublicKey:
		var hash crypto.Hash
		switch alg {
		case -257, 0:
			hash = crypto.SHA256
		case -258:
			hash = crypto.SHA384
		case -259:
			hash = crypto.SHA512
		case -37:
			hash = crypto.SHA256
		default:
			return errors.New("unsupported RSA algorithm")
		}
		var digest []byte
		switch hash {
		case crypto.SHA256:
			sum := sha256.Sum256(message)
			digest = sum[:]
		case crypto.SHA384:
			sum := sha512.Sum384(message)
			digest = sum[:]
		case crypto.SHA512:
			sum := sha512.Sum512(message)
			digest = sum[:]
		}
		if alg == -37 {
			return rsa.VerifyPSS(key, hash, digest, signature, nil)
		}
		return rsa.VerifyPKCS1v15(key, hash, digest, signature)
	}
	return errors.New("unsupported public key")
}

func parseClientData(raw []byte) (map[string]any, error) {
	var data map[string]any
	if err := json.Unmarshal(raw, &data); err != nil {
		return nil, errors.New("Invalid client data")
	}
	return data, nil
}

func originMatches(actual, expected string) bool {
	return strings.TrimRight(strings.ToLower(strings.TrimSpace(actual)), "/") == strings.TrimRight(strings.ToLower(strings.TrimSpace(expected)), "/")
}

func verifyWebAuthnAssertion(publicKeyBase64 string, authResp map[string]any, expectedChallenge, rpID, origin string, storedCounter uint32) (uint32, error) {
	response, ok := authResp["response"].(map[string]any)
	if !ok {
		return 0, errors.New("Invalid passkey response.")
	}
	clientDataRaw, err := decodeBase64Loose(stringValue(response["clientDataJSON"], 0))
	if err != nil {
		return 0, errors.New("Invalid passkey response.")
	}
	clientData, err := parseClientData(clientDataRaw)
	if err != nil {
		return 0, err
	}
	if stringValue(clientData["type"], 0) != "webauthn.get" {
		return 0, errors.New("Invalid passkey response.")
	}
	if stringValue(clientData["challenge"], 0) != expectedChallenge {
		return 0, errors.New("Invalid passkey response.")
	}
	if !originMatches(stringValue(clientData["origin"], 0), origin) {
		return 0, errors.New("Invalid passkey origin.")
	}
	authData, err := decodeBase64Loose(stringValue(response["authenticatorData"], 0))
	if err != nil || len(authData) < 37 {
		return 0, errors.New("Invalid passkey response.")
	}
	rpHash := sha256.Sum256([]byte(rpID))
	if subtle.ConstantTimeCompare(authData[:32], rpHash[:]) != 1 {
		return 0, errors.New("Invalid passkey RP ID.")
	}
	flags := authData[32]
	if flags&0x01 == 0 {
		return 0, errors.New("Passkey user presence was not verified.")
	}
	newCounter := binary.BigEndian.Uint32(authData[33:37])
	if storedCounter > 0 && newCounter <= storedCounter {
		return 0, errors.New("Passkey sign counter did not increase.")
	}
	signature, err := decodeBase64Loose(stringValue(response["signature"], 0))
	if err != nil {
		return 0, errors.New("Invalid passkey signature.")
	}
	publicKeyBytes, err := decodeBase64Loose(publicKeyBase64)
	if err != nil {
		// BetterAuth may store standard base64 padded bytes.
		publicKeyBytes, err = base64.StdEncoding.DecodeString(strings.TrimSpace(publicKeyBase64))
	}
	if err != nil || len(publicKeyBytes) == 0 {
		return 0, errors.New("This passkey is missing its public key.")
	}
	pub, alg, err := cosePublicKey(publicKeyBytes)
	if err != nil {
		return 0, errors.New("This passkey has an unsupported public key.")
	}
	clientDataHash := sha256.Sum256(clientDataRaw)
	signed := append(append([]byte{}, authData...), clientDataHash[:]...)
	if err := verifySignatureWithKey(pub, alg, signed, signature); err != nil {
		return 0, errors.New("Invalid passkey response.")
	}
	return newCounter, nil
}

func verifyWebAuthnRegistration(regResp map[string]any, expectedChallenge, rpID, origin string) (string, []byte, uint32, string, bool, string, []string, error) {
	response, ok := regResp["response"].(map[string]any)
	if !ok {
		return "", nil, 0, "", false, "", nil, errors.New("Invalid passkey registration response.")
	}
	clientDataRaw, err := decodeBase64Loose(stringValue(response["clientDataJSON"], 0))
	if err != nil {
		return "", nil, 0, "", false, "", nil, errors.New("Invalid passkey registration response.")
	}
	clientData, err := parseClientData(clientDataRaw)
	if err != nil {
		return "", nil, 0, "", false, "", nil, err
	}
	if stringValue(clientData["type"], 0) != "webauthn.create" || stringValue(clientData["challenge"], 0) != expectedChallenge {
		return "", nil, 0, "", false, "", nil, errors.New("Passkey registration could not be verified.")
	}
	if !originMatches(stringValue(clientData["origin"], 0), origin) {
		return "", nil, 0, "", false, "", nil, errors.New("Invalid passkey origin.")
	}
	attestationRaw, err := decodeBase64Loose(stringValue(response["attestationObject"], 0))
	if err != nil {
		return "", nil, 0, "", false, "", nil, errors.New("Invalid passkey registration response.")
	}
	decoded, _, err := decodeCBOR(attestationRaw)
	if err != nil {
		return "", nil, 0, "", false, "", nil, errors.New("Invalid passkey registration response.")
	}
	attestation, ok := decoded.(map[any]any)
	if !ok {
		return "", nil, 0, "", false, "", nil, errors.New("Invalid passkey registration response.")
	}
	var authData []byte
	if value, ok := attestation["authData"].([]byte); ok {
		authData = value
	} else if value, ok := attestation[int64(2)].([]byte); ok {
		authData = value
	}
	if len(authData) < 37 {
		return "", nil, 0, "", false, "", nil, errors.New("Invalid passkey registration response.")
	}
	rpHash := sha256.Sum256([]byte(rpID))
	if subtle.ConstantTimeCompare(authData[:32], rpHash[:]) != 1 {
		return "", nil, 0, "", false, "", nil, errors.New("Invalid passkey RP ID.")
	}
	flags := authData[32]
	if flags&0x01 == 0 {
		return "", nil, 0, "", false, "", nil, errors.New("Passkey user presence was not verified.")
	}
	if flags&0x40 == 0 {
		return "", nil, 0, "", false, "", nil, errors.New("Passkey registration is missing credential data.")
	}
	counter := binary.BigEndian.Uint32(authData[33:37])
	if len(authData) < 37+16+2 {
		return "", nil, 0, "", false, "", nil, errors.New("Invalid passkey registration response.")
	}
	aaguidBytes := authData[37:53]
	aaguid := hex.EncodeToString(aaguidBytes[:4]) + "-" + hex.EncodeToString(aaguidBytes[4:6]) + "-" + hex.EncodeToString(aaguidBytes[6:8]) + "-" + hex.EncodeToString(aaguidBytes[8:10]) + "-" + hex.EncodeToString(aaguidBytes[10:16])
	credLen := int(binary.BigEndian.Uint16(authData[53:55]))
	if credLen <= 0 || len(authData) < 55+credLen {
		return "", nil, 0, "", false, "", nil, errors.New("Invalid passkey registration response.")
	}
	credID := authData[55 : 55+credLen]
	coseRaw := authData[55+credLen:]
	if len(coseRaw) == 0 {
		return "", nil, 0, "", false, "", nil, errors.New("Registration returned empty public key.")
	}
	_, consumed, err := decodeCBOR(coseRaw)
	if err != nil || consumed == 0 {
		return "", nil, 0, "", false, "", nil, errors.New("Registration returned invalid public key.")
	}
	coseBytes := append([]byte{}, coseRaw[:consumed]...)
	if _, _, err := cosePublicKey(coseBytes); err != nil {
		return "", nil, 0, "", false, "", nil, errors.New("Registration returned invalid public key.")
	}
	responseID := strings.TrimSpace(stringValue(regResp["id"], 0))
	rawCredID := strings.TrimSpace(stringValue(regResp["rawId"], 0))
	credentialID := base64.RawURLEncoding.EncodeToString(credID)
	if responseID != "" && responseID != credentialID && responseID != base64.URLEncoding.EncodeToString(credID) {
		if rawCredID != "" && rawCredID != responseID {
			return "", nil, 0, "", false, "", nil, errors.New("Passkey registration could not be verified.")
		}
		// Response id may use padded base64url; normalize to the raw credential bytes.
		if decodedID, derr := decodeBase64Loose(responseID); derr == nil && !bytes.Equal(decodedID, credID) {
			return "", nil, 0, "", false, "", nil, errors.New("Passkey registration could not be verified.")
		}
	}
	deviceType := "singleDevice"
	if flags&0x08 != 0 {
		deviceType = "multiDevice"
	}
	backedUp := flags&0x10 != 0
	transports := []string{}
	if respInner, ok := response["transports"]; ok {
		transports = stringSlice(respInner)
	}
	if len(transports) == 0 {
		transports = stringSlice(regResp["transports"])
	}
	return credentialID, coseBytes, counter, deviceType, backedUp, aaguid, transports, nil
}

// ---- Passkey metadata & handlers ----

type passkeyMeta struct {
	CredentialID string
	PublicKey    string
	Counter      uint32
	Transports   []string
	AuthPasskey  bool
	RPID         string
	PRF          bool
	Name         string
	Created      string
	DeviceType   string
	BackedUp     *bool
	AAGUID       string
	RawMeta      map[string]any
	RawParams    map[string]any
}

func parsePasskeyMetaRow(account, nonce, metadata string) passkeyMeta {
	meta := map[string]any{}
	if strings.TrimSpace(metadata) != "" {
		if json.Unmarshal([]byte(metadata), &meta) != nil {
			meta = map[string]any{}
		}
	}
	params := map[string]any{}
	if raw, ok := meta["params"].(string); ok && strings.TrimSpace(raw) != "" {
		_ = json.Unmarshal([]byte(raw), &params)
	} else if rawMap, ok := meta["params"].(map[string]any); ok {
		params = cloneCompatMap(rawMap)
	} else if strings.TrimSpace(nonce) != "" {
		if json.Unmarshal([]byte(nonce), &params) != nil {
			params = map[string]any{}
		}
	}
	pick := func(key string) any {
		if v, ok := meta[key]; ok && v != nil {
			return v
		}
		return params[key]
	}
	firstString := func(values ...any) string {
		for _, value := range values {
			if text, ok := value.(string); ok && strings.TrimSpace(text) != "" {
				return strings.TrimSpace(text)
			}
		}
		return ""
	}
	credentialID := firstString(pick("credentialId"))
	if credentialID == "" && account != "" && account != "passkey" && account != "masterpass" {
		credentialID = strings.TrimSpace(account)
	}
	counter := uint32(0)
	if f, _ := queryFloat(map[string]any{"v": pick("counter")}, "v"); f > 0 {
		counter = uint32(f)
	}
	authPasskey := true
	if raw, ok := meta["authPasskey"]; ok {
		authPasskey = boolValue(raw)
	} else if raw, ok := params["authPasskey"]; ok {
		authPasskey = boolValue(raw)
	}
	var backedUp *bool
	if raw, ok := pick("backedUp").(bool); ok {
		value := raw
		backedUp = &value
	} else if raw, ok := pick("backedUp").(string); ok {
		value := strings.EqualFold(raw, "true")
		backedUp = &value
	}
	transports := stringSlice(pick("transports"))
	if len(transports) == 0 {
		transports = []string{}
	}
	return passkeyMeta{
		CredentialID: credentialID, PublicKey: firstString(pick("publicKey")), Counter: counter,
		Transports: transports, AuthPasskey: authPasskey, RPID: firstString(pick("rpId")),
		PRF: boolValue(pick("prf")), Name: firstString(pick("name")), Created: firstString(pick("created"), pick("createdAt")),
		DeviceType: firstString(pick("deviceType")), BackedUp: backedUp, AAGUID: firstString(pick("aaguid")),
		RawMeta: meta, RawParams: params,
	}
}

func (a *App) CompatListPasskeys(ctx context.Context, userID string) ([]map[string]any, error) {
	out := []map[string]any{}
	if userID == "" {
		return out, nil
	}
	type baRow struct {
		id, name, publicKey, credentialID, deviceType, transports, createdAt, aaguid string
		counter                                                                      int
		backedUp                                                                     bool
	}
	baByCredential := map[string]baRow{}
	baRows, err := a.DB.Query(ctx, `SELECT id, COALESCE(name,''), public_key, credential_id, counter, COALESCE(device_type,''), backed_up, COALESCE(transports,''), COALESCE(created_at::text,''), COALESCE(aaguid,'') FROM passkey WHERE user_id = $1`, userID)
	if err == nil {
		for baRows.Next() {
			var row baRow
			if baRows.Scan(&row.id, &row.name, &row.publicKey, &row.credentialID, &row.counter, &row.deviceType, &row.backedUp, &row.transports, &row.createdAt, &row.aaguid) == nil {
				baByCredential[row.credentialID] = row
			}
		}
		baRows.Close()
	}
	summaries := map[string]map[string]any{}
	keyRows, err := a.DB.Query(ctx, `SELECT id, COALESCE(account,''), COALESCE(nonce,''), COALESCE(metadata::text,''), COALESCE(created_at::text,'') FROM keychain WHERE user_id = $1 AND type = 'passkey' ORDER BY created_at DESC LIMIT 100`, userID)
	if err != nil {
		return nil, err
	}
	for keyRows.Next() {
		var keychainID, account, nonce, metadata, createdAt string
		if keyRows.Scan(&keychainID, &account, &nonce, &metadata, &createdAt) != nil {
			continue
		}
		parsed := parsePasskeyMetaRow(account, nonce, metadata)
		if parsed.CredentialID == "" {
			continue
		}
		ba, hasBA := baByCredential[parsed.CredentialID]
		transports := parsed.Transports
		if len(transports) == 0 && hasBA {
			transports = stringSlice(ba.transports)
		}
		name := parsed.Name
		if name == "" && hasBA {
			name = ba.name
		}
		created := parsed.Created
		if created == "" {
			created = createdAt
		}
		if created == "" && hasBA {
			created = ba.createdAt
		}
		counter := parsed.Counter
		if hasBA && uint32(ba.counter) > counter {
			counter = uint32(ba.counter)
		}
		var betterAuthID any
		if hasBA {
			betterAuthID = ba.id
		}
		var deviceType any = nullableNonEmpty(parsed.DeviceType)
		if deviceType == nil && hasBA {
			deviceType = nullableNonEmpty(ba.deviceType)
		}
		var backedUp any
		if parsed.BackedUp != nil {
			backedUp = *parsed.BackedUp
		} else if hasBA {
			backedUp = ba.backedUp
		}
		var aaguid any = nullableNonEmpty(parsed.AAGUID)
		if aaguid == nil && hasBA {
			aaguid = nullableNonEmpty(ba.aaguid)
		}
		summaries[parsed.CredentialID] = map[string]any{
			"credentialId": parsed.CredentialID, "keychainId": keychainID, "betterAuthId": betterAuthID,
			"name": nullableNonEmpty(name), "transports": transports, "authPasskey": parsed.AuthPasskey,
			"hasVaultKey": parsed.PRF, "hasLogin": parsed.AuthPasskey, "rpId": nullableNonEmpty(parsed.RPID),
			"prf": parsed.PRF, "counter": counter, "deviceType": deviceType, "backedUp": backedUp,
			"aaguid": aaguid, "createdAt": nullableNonEmpty(created),
		}
	}
	keyRows.Close()
	for cred, ba := range baByCredential {
		if _, exists := summaries[cred]; exists {
			continue
		}
		summaries[cred] = map[string]any{
			"credentialId": cred, "keychainId": nil, "betterAuthId": ba.id, "name": nullableNonEmpty(ba.name),
			"transports": stringSlice(ba.transports), "authPasskey": true, "hasVaultKey": false,
			"hasLogin": true, "rpId": nil, "prf": false, "counter": ba.counter,
			"deviceType": nullableNonEmpty(ba.deviceType), "backedUp": ba.backedUp,
			"aaguid": nullableNonEmpty(ba.aaguid), "createdAt": nullableNonEmpty(ba.createdAt),
		}
	}
	for _, entry := range summaries {
		out = append(out, entry)
	}
	return out, nil
}

func (a *App) CompatRegisterPasskey(ctx context.Context, userID string, body map[string]any, host string) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("You must be signed in to add a passkey.")
	}
	regResp, ok := body["registrationResponse"].(map[string]any)
	if !ok || regResp == nil {
		return nil, BadRequest("Invalid passkey registration response.")
	}
	expectedChallenge := strings.TrimSpace(stringValue(body["expectedChallenge"], 0))
	if expectedChallenge == "" {
		return nil, BadRequest("Missing passkey registration challenge.")
	}
	name := truncateRunes(strings.TrimSpace(stringValue(body["name"], 0)), 80)
	if name == "" {
		return nil, BadRequest("Give the passkey a name.")
	}
	wrappedKeyRaw := strings.TrimSpace(stringValue(body["wrappedKey"], 0))
	if wrappedKeyRaw == "" {
		return nil, BadRequest("Missing vault key wrap for this passkey.")
	}
	if !boolValue(body["prf"]) {
		return nil, BadRequest("Passkeys must support PRF to unlock your vault. Refresh the page and try again.")
	}
	wrappedBytes, err := decodeBase64Loose(wrappedKeyRaw)
	if err != nil || len(wrappedBytes) <= 28 || len(wrappedBytes) > 512 {
		return nil, BadRequest("Vault key wrap for this passkey is invalid.")
	}
	wrappedBase64 := base64.StdEncoding.EncodeToString(wrappedBytes)
	origin, rpID := passkeyOriginWithHost(host)
	credentialID, coseBytes, counter, deviceType, backedUp, aaguid, transports, err := verifyWebAuthnRegistration(regResp, expectedChallenge, rpID, origin)
	if err != nil {
		return nil, BadRequest(err.Error())
	}
	publicKey := base64.StdEncoding.EncodeToString(coseBytes)
	useForLogin := true
	if raw, exists := body["useForLogin"]; exists {
		useForLogin = boolValue(raw)
	}
	var existingOther bool
	rows, err := a.DB.Query(ctx, `SELECT user_id, COALESCE(account,''), COALESCE(nonce,''), COALESCE(metadata::text,'') FROM keychain WHERE type = 'passkey' LIMIT 1000`)
	if err == nil {
		for rows.Next() {
			var rowUser, account, nonce, metadata string
			if rows.Scan(&rowUser, &account, &nonce, &metadata) == nil {
				meta := parsePasskeyMetaRow(account, nonce, metadata)
				if meta.CredentialID == credentialID {
					rows.Close()
					return nil, BadRequest("This passkey is already registered.")
				}
			}
		}
		rows.Close()
	}
	var existingUser string
	err = a.DB.QueryRow(ctx, `SELECT user_id FROM passkey WHERE credential_id = $1 LIMIT 1`, credentialID).Scan(&existingUser)
	if err == nil && existingUser != userID {
		existingOther = true
	}
	if existingOther {
		return nil, BadRequest("This passkey is already registered.")
	}
	nowISO := isoValue(compatNow())
	paramsJSON, _ := json.Marshal(map[string]any{
		"name": name, "publicKey": publicKey, "counter": counter, "transports": transports, "created": nowISO,
		"rpId": rpID, "prf": true, "authPasskey": useForLogin, "deviceType": deviceType, "backedUp": backedUp, "aaguid": aaguid,
	})
	metaMap := map[string]any{
		"credentialId": credentialID, "publicKey": publicKey, "counter": counter, "transports": transports,
		"name": name, "rpId": rpID, "prf": true, "authPasskey": useForLogin, "authPass": false, "isBackup": false,
		"created": nowISO, "deviceType": deviceType, "backedUp": backedUp, "aaguid": aaguid, "params": string(paramsJSON),
	}
	metadataJSON, _ := json.Marshal(metaMap)
	keychainID := id.New()
	if _, err := a.DB.Exec(ctx, `
		INSERT INTO keychain (id, user_id, account, type, encrypted_payload, nonce, metadata, created_at, updated_at)
		VALUES ($1,$2,'passkey','passkey',$3,$4,$5,$6,$6)`,
		keychainID, userID, wrappedBase64, string(paramsJSON), string(metadataJSON), nowISO); err != nil {
		return nil, Internal(err)
	}
	if useForLogin {
		if existingUser == userID {
			_, _ = a.DB.Exec(ctx, `UPDATE passkey SET name = $2, public_key = $3, counter = $4, device_type = $5, backed_up = $6, transports = $7, aaguid = $8 WHERE user_id = $1 AND credential_id = $9`,
				userID, name, publicKey, counter, deviceType, backedUp, strings.Join(transports, ","), aaguid, credentialID)
		} else {
			_, _ = a.DB.Exec(ctx, `
				INSERT INTO passkey (id, name, public_key, user_id, credential_id, counter, device_type, backed_up, transports, created_at, aaguid)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
				id.New(), name, publicKey, userID, credentialID, counter, deviceType, backedUp, strings.Join(transports, ","), nowISO, aaguid)
		}
	}
	return map[string]any{
		"success": true, "credentialId": credentialID, "publicKey": publicKey, "counter": counter,
		"deviceType": deviceType, "backedUp": backedUp, "aaguid": nullableNonEmpty(aaguid),
		"transports": transports, "authPasskey": useForLogin,
	}, nil
}

func passkeyOriginWithHost(host string) (string, string) {
	origin := strings.TrimRight(strings.TrimSpace(os.Getenv("BETTER_AUTH_URL")), "/")
	if origin == "" {
		origin = strings.TrimRight(strings.TrimSpace(os.Getenv("NEXT_PUBLIC_APP_URL")), "/")
	}
	if origin == "" {
		origin = strings.TrimRight(strings.TrimSpace(os.Getenv("APP_URL")), "/")
	}
	host = strings.TrimSpace(host)
	if host != "" {
		hostname := strings.ToLower(host)
		if strings.HasPrefix(hostname, "[") {
			if idx := strings.Index(hostname, "]"); idx > 0 {
				hostname = hostname[:idx+1]
			}
		} else if idx := strings.LastIndex(hostname, ":"); idx > 0 {
			hostname = hostname[:idx]
		}
		if hostname == "localhost" || hostname == "127.0.0.1" || hostname == "::1" || hostname == "[::1]" {
			origin = "http://" + host
		}
	}
	if origin == "" {
		origin = "http://localhost:3005"
	}
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Hostname() == "" {
		return "http://localhost:3005", "localhost"
	}
	hostname := strings.ToLower(parsed.Hostname())
	rpID := hostname
	if hostname == "www.kylrix.tech" {
		rpID = "kylrix.tech"
	} else if hostname == "www.kylrix.space" {
		rpID = "kylrix.space"
	}
	return parsed.Scheme + "://" + parsed.Host, rpID
}

func updateKeychainPasskeyFields(rawMeta, rawParams map[string]any, patch map[string]any) (string, string) {
	meta := cloneCompatMap(rawMeta)
	params := cloneCompatMap(rawParams)
	for key, value := range patch {
		meta[key] = value
		params[key] = value
	}
	paramsJSON, _ := json.Marshal(params)
	meta["params"] = string(paramsJSON)
	metadataJSON, _ := json.Marshal(meta)
	return string(paramsJSON), string(metadataJSON)
}

func (a *App) CompatUpdatePasskey(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Unauthorized")
	}
	credentialID := strings.TrimSpace(stringValue(body["credentialId"], 0))
	if credentialID == "" {
		return nil, BadRequest("Missing passkey credential.")
	}
	_, hasName := body["name"]
	nameValue := truncateRunes(strings.TrimSpace(stringValue(body["name"], 0)), 80)
	authRaw, hasAuth := body["authPasskey"]
	if !hasName && !hasAuth {
		return nil, BadRequest("Nothing to update for this passkey.")
	}
	var keychainID, createdAt string
	foundKeychain := false
	rows, err := a.DB.Query(ctx, `SELECT id, COALESCE(account,''), COALESCE(nonce,''), COALESCE(metadata::text,''), COALESCE(created_at::text,'') FROM keychain WHERE user_id = $1 AND type = 'passkey'`, userID)
	if err != nil {
		return nil, err
	}
	var parsed passkeyMeta
	for rows.Next() {
		var qid, qacc, qnonce, qmeta, qcreated string
		if rows.Scan(&qid, &qacc, &qnonce, &qmeta, &qcreated) == nil {
			candidate := parsePasskeyMetaRow(qacc, qnonce, qmeta)
			if candidate.CredentialID == credentialID {
				keychainID, createdAt = qid, qcreated
				parsed = candidate
				foundKeychain = true
				break
			}
		}
	}
	rows.Close()
	var baCount int
	_ = a.DB.QueryRow(ctx, `SELECT COUNT(*) FROM passkey WHERE user_id = $1 AND credential_id = $2`, userID, credentialID).Scan(&baCount)
	if !foundKeychain && baCount == 0 {
		return nil, BadRequest("Passkey not found.")
	}
	nowISO := isoValue(compatNow())
	if hasName {
		if foundKeychain {
			nextNonce, nextMeta := updateKeychainPasskeyFields(parsed.RawMeta, parsed.RawParams, map[string]any{"name": nameValue})
			if _, err := a.DB.Exec(ctx, `UPDATE keychain SET nonce = $2, metadata = $3, updated_at = $4 WHERE id = $1 AND user_id = $5`, keychainID, nextNonce, nextMeta, nowISO, userID); err != nil {
				return nil, BadRequest("Could not rename the passkey. Please try again.")
			}
		}
		if baCount > 0 {
			_, _ = a.DB.Exec(ctx, `UPDATE passkey SET name = $3 WHERE user_id = $1 AND credential_id = $2`, userID, credentialID, nameValue)
		}
	}
	if hasAuth {
		enabled := boolValue(authRaw)
		if foundKeychain {
			nextNonce, nextMeta := updateKeychainPasskeyFields(parsed.RawMeta, parsed.RawParams, map[string]any{"authPasskey": enabled})
			if _, err := a.DB.Exec(ctx, `UPDATE keychain SET nonce = $2, metadata = $3, updated_at = $4 WHERE id = $1 AND user_id = $5`, keychainID, nextNonce, nextMeta, nowISO, userID); err != nil {
				return nil, BadRequest("Could not update sign in for this passkey. Please try again.")
			}
			if enabled {
				if parsed.PublicKey == "" {
					return nil, BadRequest("This passkey is missing its public key. Please add it again.")
				}
				if baCount == 0 {
					var owner string
					if err := a.DB.QueryRow(ctx, `SELECT user_id FROM passkey WHERE credential_id = $1 LIMIT 1`, credentialID).Scan(&owner); err == nil && owner != userID {
						return nil, BadRequest("This passkey is already linked to another account.")
					}
					deviceType := parsed.DeviceType
					if deviceType == "" {
						deviceType = "singleDevice"
					}
					backedUp := false
					if parsed.BackedUp != nil {
						backedUp = *parsed.BackedUp
					}
					_, _ = a.DB.Exec(ctx, `INSERT INTO passkey (id, name, public_key, user_id, credential_id, counter, device_type, backed_up, transports, created_at, aaguid) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
						id.New(), parsed.Name, parsed.PublicKey, userID, credentialID, parsed.Counter, deviceType, backedUp, strings.Join(parsed.Transports, ","), createdAt, parsed.AAGUID)
				}
			} else {
				_, _ = a.DB.Exec(ctx, `DELETE FROM passkey WHERE user_id = $1 AND credential_id = $2`, userID, credentialID)
			}
		} else if !enabled {
			_, _ = a.DB.Exec(ctx, `DELETE FROM passkey WHERE user_id = $1 AND credential_id = $2`, userID, credentialID)
		}
	}
	return map[string]any{"success": true}, nil
}

func (a *App) CompatDeletePasskey(ctx context.Context, userID string, body map[string]any) (map[string]any, error) {
	if userID == "" {
		return nil, BadRequest("Unauthorized")
	}
	credentialID := strings.TrimSpace(stringValue(body["credentialId"], 0))
	keychainID := strings.TrimSpace(stringValue(body["keychainId"], 0))
	if credentialID == "" && keychainID == "" {
		return nil, BadRequest("Missing passkey identifier.")
	}
	credIDs := map[string]bool{}
	if credentialID != "" {
		credIDs[credentialID] = true
	}
	rows, err := a.DB.Query(ctx, `SELECT id, COALESCE(account,''), COALESCE(nonce,''), COALESCE(metadata::text,'') FROM keychain WHERE user_id = $1 AND type = 'passkey'`, userID)
	if err != nil {
		return nil, err
	}
	matchIDs := []string{}
	for rows.Next() {
		var qid, account, nonce, metadata string
		if rows.Scan(&qid, &account, &nonce, &metadata) == nil {
			parsed := parsePasskeyMetaRow(account, nonce, metadata)
			match := (keychainID != "" && qid == keychainID) || (credentialID != "" && parsed.CredentialID == credentialID)
			if match {
				matchIDs = append(matchIDs, qid)
				if parsed.CredentialID != "" {
					credIDs[parsed.CredentialID] = true
				}
			}
		}
	}
	rows.Close()
	for _, matchID := range matchIDs {
		_, _ = a.DB.Exec(ctx, `DELETE FROM keychain WHERE id = $1 AND user_id = $2`, matchID, userID)
	}
	for cred := range credIDs {
		_, _ = a.DB.Exec(ctx, `DELETE FROM passkey WHERE user_id = $1 AND credential_id = $2`, userID, cred)
	}
	return map[string]any{"success": true}, nil
}

func (a *App) CompatGetPasskeyLoginStrategy(ctx context.Context) (map[string]any, error) {
	state := map[string]bool{}
	eligible := map[string]bool{}
	disabled := map[string]bool{}
	rows, err := a.DB.Query(ctx, `SELECT COALESCE(account,''), COALESCE(nonce,''), COALESCE(metadata::text,'') FROM keychain WHERE type = 'passkey' LIMIT 2000`)
	if err == nil {
		for rows.Next() {
			var account, nonce, metadata string
			if rows.Scan(&account, &nonce, &metadata) == nil {
				parsed := parsePasskeyMetaRow(account, nonce, metadata)
				if parsed.CredentialID == "" {
					continue
				}
				previous := state[parsed.CredentialID]
				state[parsed.CredentialID] = previous || parsed.AuthPasskey
			}
		}
		rows.Close()
	}
	for cred, canLogin := range state {
		if canLogin {
			eligible[cred] = true
		} else {
			disabled[cred] = true
		}
	}
	mirrored := map[string]bool{}
	baRows, err := a.DB.Query(ctx, `SELECT credential_id FROM passkey LIMIT 2000`)
	if err == nil {
		for baRows.Next() {
			var cred string
			if baRows.Scan(&cred) == nil && cred != "" {
				mirrored[cred] = true
			}
		}
		baRows.Close()
	}
	baLogin := map[string]bool{}
	for cred := range mirrored {
		if !disabled[cred] {
			baLogin[cred] = true
		}
	}
	unmirrored := 0
	for cred := range eligible {
		if !mirrored[cred] {
			unmirrored++
		}
	}
	loginCapable := map[string]bool{}
	for cred := range eligible {
		loginCapable[cred] = true
	}
	for cred := range baLogin {
		loginCapable[cred] = true
	}
	return map[string]any{
		"success": true, "native": unmirrored == 0 && len(loginCapable) > 0,
		"eligibleCount": len(loginCapable), "unmirroredCount": unmirrored,
	}, nil
}

func (a *App) CompatGetPasskeyLoginOptions(ctx context.Context, ip string) (map[string]any, error) {
	if err := a.checkRate("passkey-options:"+ip, 30, time.Minute); err != nil {
		return map[string]any{"success": false, "error": "Too many attempts. Wait a minute and try again."}, nil
	}
	origin, rpID := passkeyOriginWithHost(RequestMetaFromContext(ctx).Host)
	_ = origin
	challengeBytes := make([]byte, 32)
	if _, err := rand.Read(challengeBytes); err != nil {
		return map[string]any{"success": false, "error": "Could not start passkey sign in."}, nil
	}
	challenge := base64.RawURLEncoding.EncodeToString(challengeBytes)
	expiresAt := time.Now().Add(passkeyChallengeTTL).UnixMilli()
	return map[string]any{
		"success": true,
		"options": map[string]any{
			"rpId": rpID, "challenge": challenge, "allowCredentials": []any{},
			"userVerification": "preferred", "timeout": 60000,
		},
		"challengeToken": createChallengeTokenGo(challenge, expiresAt),
	}, nil
}

func (a *App) CompatGetPasskeyLoginOptionsAuth(ctx context.Context, userID string) (map[string]any, error) {
	origin, rpID := passkeyOriginWithHost(RequestMetaFromContext(ctx).Host)
	_ = origin
	challengeBytes := make([]byte, 32)
	if _, err := rand.Read(challengeBytes); err != nil {
		return map[string]any{"success": false, "error": "Could not start passkey verification."}, nil
	}
	challenge := base64.RawURLEncoding.EncodeToString(challengeBytes)
	expiresAt := time.Now().Add(passkeyChallengeTTL).UnixMilli()
	disabled := map[string]bool{}
	allowed := []map[string]any{}
	rows, err := a.DB.Query(ctx, `SELECT COALESCE(account,''), COALESCE(nonce,''), COALESCE(metadata::text,'') FROM keychain WHERE user_id = $1 AND type = 'passkey'`, userID)
	if err == nil {
		type pair struct {
			cred string
			auth bool
		}
		entries := []pair{}
		for rows.Next() {
			var account, nonce, metadata string
			if rows.Scan(&account, &nonce, &metadata) == nil {
				parsed := parsePasskeyMetaRow(account, nonce, metadata)
				if parsed.CredentialID != "" {
					entries = append(entries, pair{parsed.CredentialID, parsed.AuthPasskey})
				}
			}
		}
		rows.Close()
		for _, entry := range entries {
			if !entry.auth {
				disabled[entry.cred] = true
			}
		}
		seen := map[string]bool{}
		for _, entry := range entries {
			if entry.auth && !seen[entry.cred] {
				seen[entry.cred] = true
				allowed = append(allowed, map[string]any{"id": entry.cred, "type": "public-key"})
			}
		}
	}
	baRows, err := a.DB.Query(ctx, `SELECT credential_id FROM passkey WHERE user_id = $1`, userID)
	if err == nil {
		for baRows.Next() {
			var cred string
			if baRows.Scan(&cred) == nil && cred != "" && !disabled[cred] {
				found := false
				for _, item := range allowed {
					if stringValue(item["id"], 0) == cred {
						found = true
						break
					}
				}
				if !found {
					allowed = append(allowed, map[string]any{"id": cred, "type": "public-key"})
				}
			}
		}
		baRows.Close()
	}
	if len(allowed) == 0 {
		return map[string]any{"success": false, "error": "No passkey is available for this account."}, nil
	}
	return map[string]any{
		"success": true,
		"options": map[string]any{
			"rpId": rpID, "challenge": challenge, "allowCredentials": allowed,
			"userVerification": "preferred", "timeout": 60000,
		},
		"challengeToken": createChallengeTokenGo(challenge, expiresAt),
	}, nil
}

func (a *App) verifyPasskeyForUser(ctx context.Context, userID string, authResp map[string]any, challengeToken string) (uint32, string, error) {
	if authResp == nil {
		return 0, "", errors.New("Invalid passkey response.")
	}
	credID := strings.TrimSpace(stringValue(authResp["id"], 0))
	if credID == "" {
		return 0, "", errors.New("Credential not found.")
	}
	if challengeToken == "" {
		return 0, "", errors.New("Invalid challenge token.")
	}
	var keychainID, account, nonce, metadata string
	parsed := passkeyMeta{}
	foundKeychain := false
	rows, err := a.DB.Query(ctx, `SELECT id, COALESCE(account,''), COALESCE(nonce,''), COALESCE(metadata::text,'') FROM keychain WHERE user_id = $1 AND type = 'passkey'`, userID)
	if err == nil {
		for rows.Next() {
			var qid, qacc, qnonce, qmeta string
			if rows.Scan(&qid, &qacc, &qnonce, &qmeta) == nil {
				candidate := parsePasskeyMetaRow(qacc, qnonce, qmeta)
				if candidate.CredentialID == credID {
					keychainID, account, nonce, metadata = qid, qacc, qnonce, qmeta
					parsed = candidate
					foundKeychain = true
					break
				}
			}
		}
		rows.Close()
	}
	var baID, baPublicKey string
	var baCounter int
	baFound := false
	if !foundKeychain {
		err = a.DB.QueryRow(ctx, `SELECT id, public_key, COALESCE(counter,0) FROM passkey WHERE credential_id = $1 AND user_id = $2 LIMIT 1`, credID, userID).Scan(&baID, &baPublicKey, &baCounter)
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, "", errors.New("Credential not found.")
		}
		if err != nil {
			return 0, "", errors.New("Credential not found.")
		}
		baFound = true
	}
	var publicKey string
	var storedCounter uint32
	if foundKeychain {
		if !parsed.AuthPasskey {
			return 0, "", errors.New("This passkey is not authorized for login.")
		}
		if parsed.PublicKey == "" {
			return 0, "", errors.New("This passkey is missing its public key.")
		}
		publicKey = parsed.PublicKey
		storedCounter = parsed.Counter
		if baFound && uint32(baCounter) > storedCounter {
			storedCounter = uint32(baCounter)
		}
	} else {
		if baPublicKey == "" {
			return 0, "", errors.New("This passkey is missing its public key.")
		}
		publicKey = baPublicKey
		storedCounter = uint32(baCounter)
	}
	challenge, expiresAt, expired, ok := verifyChallengeTokenGo(challengeToken)
	if !ok || challenge == "" {
		if expired {
			return 0, "", errors.New("Passkey verification expired. Please retry.")
		}
		return 0, "", errors.New("Invalid challenge token.")
	}
	if !a.burnPasskeyChallenge(ctx, "auth", userID, "", challengeToken, challenge, expiresAt) {
		return 0, "", errors.New("This passkey challenge was already used. Please retry.")
	}
	origin, rpID := passkeyOriginWithHost(RequestMetaFromContext(ctx).Host)
	newCounter, err := verifyWebAuthnAssertion(publicKey, authResp, challenge, rpID, origin, storedCounter)
	if err != nil {
		return 0, "", err
	}
	nowISO := isoValue(compatNow())
	if foundKeychain {
		_, _ = a.DB.Exec(ctx, `UPDATE keychain SET nonce = $2, metadata = $3, updated_at = $4 WHERE id = $1`, keychainID, account, nonce, metadata)
		_ = parsed
		nextNonce, nextMeta := updateKeychainPasskeyFields(parsed.RawMeta, parsed.RawParams, map[string]any{"counter": newCounter})
		_, _ = a.DB.Exec(ctx, `UPDATE keychain SET nonce = $2, metadata = $3, updated_at = $4 WHERE id = $1`, keychainID, nextNonce, nextMeta, nowISO)
	}
	if baFound || foundKeychain {
		_, _ = a.DB.Exec(ctx, `UPDATE passkey SET counter = $3 WHERE user_id = $1 AND credential_id = $2`, userID, credID, newCounter)
	}
	return newCounter, publicKey, nil
}

func (a *App) CompatVerifyPasskeyLogin(ctx context.Context, body map[string]any) (map[string]any, string, error) {
	authResp, _ := body["authResp"].(map[string]any)
	if authResp == nil {
		return map[string]any{"success": false, "error": "Invalid passkey response."}, "", nil
	}
	credID := strings.TrimSpace(stringValue(authResp["id"], 0))
	if credID == "" {
		return map[string]any{"success": false, "error": "Credential not found."}, "", nil
	}
	challengeToken := strings.TrimSpace(stringValue(body["challengeToken"], 0))
	if challengeToken == "" {
		return map[string]any{"success": false, "error": "Invalid challenge token."}, "", nil
	}
	var ownerID, publicKey string
	var storedCounter int
	err := a.DB.QueryRow(ctx, `SELECT user_id, public_key, COALESCE(counter,0) FROM passkey WHERE credential_id = $1 LIMIT 1`, credID).Scan(&ownerID, &publicKey, &storedCounter)
	if errors.Is(err, pgx.ErrNoRows) {
		return map[string]any{"success": false, "error": "Credential not found."}, "", nil
	}
	if err != nil {
		return nil, "", err
	}
	var keychainWrapped string
	var keychainID, account, nonce, metadata string
	parsed := passkeyMeta{}
	foundKeychain := false
	rows, _ := a.DB.Query(ctx, `SELECT id, COALESCE(account,''), COALESCE(nonce,''), COALESCE(metadata::text,''), encrypted_payload FROM keychain WHERE type = 'passkey' AND user_id = $1`, ownerID)
	if rows != nil {
		for rows.Next() {
			var qid, qacc, qnonce, qmeta, qpayload string
			if rows.Scan(&qid, &qacc, &qnonce, &qmeta, &qpayload) == nil {
				candidate := parsePasskeyMetaRow(qacc, qnonce, qmeta)
				if candidate.CredentialID == credID {
					keychainWrapped = qpayload
					keychainID, account, nonce, metadata = qid, qacc, qnonce, qmeta
					parsed = candidate
					foundKeychain = true
					break
				}
			}
		}
		rows.Close()
	}
	if foundKeychain && !parsed.AuthPasskey {
		return map[string]any{"success": false, "error": "This passkey is not authorized for login."}, "", nil
	}
	publicKey = strings.TrimSpace(publicKey)
	if foundKeychain && parsed.PublicKey != "" {
		publicKey = parsed.PublicKey
	}
	if storedCounter > int(parsed.Counter) {
		// stored better-auth counter is authoritative
	}
	challenge, expiresAt, expired, ok := verifyChallengeTokenGo(challengeToken)
	if !ok || challenge == "" {
		if expired {
			return map[string]any{"success": false, "error": "Login session expired. Please retry."}, "", nil
		}
		return map[string]any{"success": false, "error": "Invalid challenge token."}, "", nil
	}
	if !a.burnPasskeyChallenge(ctx, "login", ownerID, "", challengeToken, challenge, expiresAt) {
		return map[string]any{"success": false, "error": "This passkey challenge was already used. Please retry."}, "", nil
	}
	origin, rpID := passkeyOriginWithHost(RequestMetaFromContext(ctx).Host)
	newCounter, err := verifyWebAuthnAssertion(publicKey, authResp, challenge, rpID, origin, uint32(maxInt(storedCounter, int(parsed.Counter))))
	if err != nil {
		return map[string]any{"success": false, "error": err.Error()}, "", nil
	}
	nowISO := isoValue(compatNow())
	if foundKeychain {
		nextNonce, nextMeta := updateKeychainPasskeyFields(parsed.RawMeta, parsed.RawParams, map[string]any{"counter": newCounter})
		_, _ = a.DB.Exec(ctx, `UPDATE keychain SET nonce = $2, metadata = $3, updated_at = $4 WHERE id = $1`, keychainID, nextNonce, nextMeta, nowISO)
		_ = account
		_ = nonce
		_ = metadata
	}
	_, _ = a.DB.Exec(ctx, `UPDATE passkey SET counter = $3 WHERE user_id = $1 AND credential_id = $2`, ownerID, credID, newCounter)
	var locked bool
	_ = a.DB.QueryRow(ctx, `SELECT is_locked FROM users WHERE id = $1`, ownerID).Scan(&locked)
	if locked {
		return map[string]any{"success": false, "error": "This account is locked. Unlock it before signing in."}, "", nil
	}
	session, raw, err := a.Auth.CreateSession(ctx, ownerID, RequestMetaFromContext(ctx).IP, RequestMetaFromContext(ctx).UserAgent)
	if err != nil {
		return map[string]any{"success": false, "error": "Could not create a session. Please retry."}, "", nil
	}
	_ = session
	a.auditBy(ctx, ownerID, "auth.passkey.signin", "session", session.ID, nil)
	return map[string]any{
		"success": true, "verified": true, "userId": ownerID, "wrappedKey": keychainWrapped,
	}, raw, nil
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

func totpValidate(secretRaw, code string) bool {
	code = strings.TrimSpace(code)
	if len(code) != 6 {
		return false
	}
	clean := strings.ToUpper(strings.ReplaceAll(strings.ReplaceAll(strings.TrimSpace(secretRaw), " ", ""), "-", ""))
	clean = strings.TrimRight(clean, "=")
	secret, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(clean)
	if err != nil || len(secret) == 0 {
		return false
	}
	now := time.Now().Unix() / 30
	for _, offset := range []int64{-1, 0, 1} {
		counter := uint64(now + offset)
		buf := make([]byte, 8)
		binary.BigEndian.PutUint64(buf, counter)
		mac := hmac.New(sha1.New, secret)
		mac.Write(buf)
		sum := mac.Sum(nil)
		idx := int(sum[len(sum)-1] & 0x0f)
		value := (uint32(sum[idx]&0x7f) << 24) | (uint32(sum[idx+1]) << 16) | (uint32(sum[idx+2]) << 8) | uint32(sum[idx+3])
		otp := fmt.Sprintf("%06d", value%1000000)
		if subtle.ConstantTimeCompare([]byte(otp), []byte(code)) == 1 {
			return true
		}
	}
	return false
}

func (a *App) verifyTwoFactorCode(ctx context.Context, userID, code, mode string) bool {
	var secret, backupCodes string
	var verified bool
	if err := a.DB.QueryRow(ctx, `SELECT secret, backup_codes, verified FROM two_factor WHERE user_id = $1 LIMIT 1`, userID).Scan(&secret, &backupCodes, &verified); err != nil {
		return false
	}
	if !verified {
		return false
	}
	if mode == "backup" {
		var list []string
		if json.Unmarshal([]byte(backupCodes), &list) != nil {
			return false
		}
		for i, entry := range list {
			plainMatch := subtle.ConstantTimeCompare([]byte(entry), []byte(code)) == 1
			hashedMatch := subtle.ConstantTimeCompare([]byte(strings.ToLower(entry)), []byte(hashHex(code))) == 1
			if plainMatch || hashedMatch {
				list = append(list[:i], list[i+1:]...)
				encoded, _ := json.Marshal(list)
				_, _ = a.DB.Exec(ctx, `UPDATE two_factor SET backup_codes = $2 WHERE user_id = $1`, userID, string(encoded))
				return true
			}
		}
		return false
	}
	if totpValidate(secret, code) {
		return true
	}
	return false
}

func (a *App) verifyMasterpass(ctx context.Context, userID, password string) bool {
	if strings.TrimSpace(password) == "" {
		return false
	}
	rows, err := a.DB.Query(ctx, `SELECT encrypted_payload, COALESCE(nonce,''), COALESCE(metadata::text,'') FROM keychain WHERE user_id = $1 AND type = 'password' LIMIT 10`, userID)
	if err != nil {
		return false
	}
	defer rows.Close()
	for rows.Next() {
		var wrapped, nonce, metadata string
		if rows.Scan(&wrapped, &nonce, &metadata) != nil || wrapped == "" {
			continue
		}
		meta := map[string]any{}
		if json.Unmarshal([]byte(metadata), &meta) != nil {
			meta = map[string]any{}
		}
		salt := nonce
		if raw, ok := meta["salt"].(string); ok && salt == "" {
			salt = raw
		}
		if salt == "" {
			continue
		}
		if verifyMasterpassRow(password, salt, wrapped, meta) {
			return true
		}
	}
	return false
}

func parseSaltBytes(raw string) []byte {
	trimmed := strings.TrimSpace(raw)
	if len(trimmed) >= 32 && len(trimmed) <= 64 && len(trimmed)%2 == 0 {
		if decoded, err := hex.DecodeString(trimmed); err == nil {
			return decoded
		}
	}
	if decoded, err := decodeBase64Loose(trimmed); err == nil && len(decoded) > 0 {
		return decoded
	}
	return []byte(trimmed)
}

func parseWrappedKeyBytes(raw string) []byte {
	trimmed := strings.TrimSpace(raw)
	if len(trimmed) == 64 {
		if decoded, err := hex.DecodeString(trimmed); err == nil {
			return decoded
		}
	}
	if decoded, err := decodeBase64Loose(trimmed); err == nil {
		return decoded
	}
	if decoded, err := base64.StdEncoding.DecodeString(trimmed); err == nil {
		return decoded
	}
	return nil
}

func keychainParamsForMaster(meta map[string]any) any {
	if raw, ok := meta["params"]; ok {
		if text, ok := raw.(string); ok {
			var parsed any
			if json.Unmarshal([]byte(text), &parsed) == nil {
				return parsed
			}
		}
		return raw
	}
	return meta
}

func masterParamsIndicate(params any, marker string) bool {
	switch value := params.(type) {
	case string:
		return strings.Contains(strings.ToLower(value), marker)
	case map[string]any:
		for _, key := range []string{"algo", "algorithm"} {
			if text, ok := value[key].(string); ok && strings.Contains(strings.ToLower(text), marker) {
				return true
			}
		}
		if marker == "argon" {
			_, hasMem := value["memory"]
			_, hasMemCost := value["memoryCost"]
			return hasMem || hasMemCost
		}
	}
	return false
}

func deriveMasterKey(password string, salt []byte, isArgon bool) [][]byte {
	if isArgon {
		return [][]byte{argon2IDKeyCompat([]byte(password), salt, 3, 65536, 4, 32)}
	}
	return [][]byte{
		pbkdf2KeyCompat([]byte(password), salt, 600000, 32),
		pbkdf2KeyCompat([]byte(password), salt, 100000, 32),
	}
}

func verifyMasterpassRow(password, saltRaw, wrappedRaw string, meta map[string]any) bool {
	salt := parseSaltBytes(saltRaw)
	wrapped := parseWrappedKeyBytes(wrappedRaw)
	if len(wrapped) <= 16 {
		return false
	}
	iv := wrapped[:16]
	ciphertext := wrapped[16:]
	params := keychainParamsForMaster(meta)
	paramsArgon := masterParamsIndicate(params, "argon")
	isArgon := paramsArgon || len(salt) == 32
	if raw, ok := meta["isArgon"]; ok && raw != nil {
		isArgon = boolValue(raw) || paramsArgon
	} else if masterParamsIndicate(params, "pbkdf2") {
		isArgon = false
	}
	keys := deriveMasterKey(password, salt, isArgon)
	for _, key := range keys {
		if tryDecryptWrappedMek(key, iv, ciphertext) {
			return true
		}
	}
	if isArgon {
		for _, key := range deriveMasterKey(password, salt, false) {
			if tryDecryptWrappedMek(key, iv, ciphertext) {
				return true
			}
		}
	}
	return false
}

func argon2IDKeyCompat(password, salt []byte, timeCost, memory uint32, threads uint8, keyLen uint32) []byte {
	return argon2.IDKey(password, salt, timeCost, memory, threads, keyLen)
}

func pbkdf2KeyCompat(password, salt []byte, iter, keyLen int) []byte {
	return pbkdf2.Key(password, salt, iter, keyLen, sha256.New)
}

func tryDecryptWrappedMek(key, iv, ciphertext []byte) bool {
	block, err := aes.NewCipher(key)
	if err != nil {
		return false
	}
	gcm, err := cipher.NewGCMWithNonceSize(block, len(iv))
	if err != nil {
		return false
	}
	plaintext, err := gcm.Open(nil, iv, ciphertext, nil)
	if err != nil {
		return false
	}
	if len(plaintext) == 32 {
		return true
	}
	if decoded := parseWrappedKeyBytes(strings.Trim(strings.TrimSpace(string(plaintext)), "\"'")); len(decoded) == 32 {
		return true
	}
	return false
}
