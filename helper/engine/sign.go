package engine

import (
	"context"
	"crypto/ed25519"
	"crypto/sha512"
	_ "embed"
	"encoding/base64"
	"errors"
	"strings"
)

// The public halves of the keys that sign a release. tools/sign.py makes the key and the signatures, and keeps this list
// the same as the Studio's own. While it is empty, a release is checked by its sums only.
//
//go:embed release_keys.txt
var keyList string

var errUnsigned = errors.New("this release does not carry the signature of Antariksha's maker, so it is not used")

func releaseKeys() (keys []ed25519.PublicKey) {
	for line := range strings.Lines(keyList) {
		line = strings.TrimSpace(line)
		if line == "" || line[0] == '#' {
			continue
		}
		k, err := base64.StdEncoding.DecodeString(line)
		if err != nil || len(k) != ed25519.PublicKeySize {
			panic("release_keys.txt: " + line) // found by the tests, never on a user's PC
		}
		keys = append(keys, k)
	}
	return keys
}

func signed(data, signature []byte, keys []ed25519.PublicKey) bool {
	sig, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(signature)))
	if err != nil || len(sig) != ed25519.SignatureSize {
		return false
	}
	sum := sha512.Sum512(data)
	message := append([]byte("Antariksha release file\n"), sum[:]...)
	for _, k := range keys {
		if ed25519.Verify(k, message, sig) {
			return true
		}
	}
	return false
}

// checkSigned asks for the signature next to the parts list. The list holds the sum of every zip, so it covers them all.
func checkSigned(ctx context.Context, url string, data []byte) error {
	keys := releaseKeys()
	if len(keys) == 0 {
		return nil
	}
	sig, err := getBytes(ctx, url+".sig", 1<<10)
	if err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return errors.Join(errUnsigned, err)
	}
	if !signed(data, sig, keys) {
		return errUnsigned
	}
	return nil
}
