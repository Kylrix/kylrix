package app

import (
	"fmt"
	"net/http"
)

type Error struct {
	Status     int
	Code       string
	Message    string
	RetryAfter int
}

func (e *Error) Error() string {
	return e.Message
}

func Err(status int, code, message string) *Error {
	return &Error{Status: status, Code: code, Message: message}
}

func BadRequest(message string) *Error {
	return Err(http.StatusBadRequest, "bad_request", message)
}

func Unauthorized(message string) *Error {
	if message == "" {
		message = "Sign in or provide a valid token"
	}
	return Err(http.StatusUnauthorized, "unauthorized", message)
}

func Forbidden(message string) *Error {
	if message == "" {
		message = "Forbidden"
	}
	return Err(http.StatusForbidden, "forbidden", message)
}

func NotFound(message string) *Error {
	if message == "" {
		message = "Not found"
	}
	return Err(http.StatusNotFound, "not_found", message)
}

func Conflict(message string) *Error {
	if message == "" {
		message = "Conflict"
	}
	return Err(http.StatusConflict, "conflict", message)
}

func Internal(err error) *Error {
	return &Error{Status: http.StatusInternalServerError, Code: "internal_error", Message: fmt.Sprintf("internal error: %v", err)}
}
