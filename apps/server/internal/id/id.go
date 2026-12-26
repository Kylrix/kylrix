package id

import (
	"crypto/rand"
	"math/big"
	"time"
)

const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

var radix = big.NewInt(32)

// New returns a 26-character ULID-compatible sortable identifier.
func New() string {
	var raw [16]byte
	ms := uint64(time.Now().UnixMilli())
	raw[0] = byte(ms >> 40)
	raw[1] = byte(ms >> 32)
	raw[2] = byte(ms >> 24)
	raw[3] = byte(ms >> 16)
	raw[4] = byte(ms >> 8)
	raw[5] = byte(ms)
	if _, err := rand.Read(raw[6:]); err != nil {
		panic("kylrix/id: crypto/rand failed: " + err.Error())
	}
	value := new(big.Int).SetBytes(raw[:])
	value.Lsh(value, 2)
	out := make([]byte, 26)
	rem := new(big.Int)
	for i := 25; i >= 0; i-- {
		value.QuoRem(value, radix, rem)
		out[i] = alphabet[rem.Int64()]
	}
	return string(out)
}

// NewPrefixed returns a prefixed identifier, useful for internal rows.
func NewPrefixed(prefix string) string {
	if prefix == "" {
		return New()
	}
	return prefix + "_" + New()
}
