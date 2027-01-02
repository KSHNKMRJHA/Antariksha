package engine

import (
	"context"
	"crypto/ed25519"
	"crypto/sha512"
	"encoding/base64"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// Made by tools/sign.py with the key 00 01 02 … 1f, so this also shows that both programs agree.
const (
	testKey = "A6EHv/POEL4dcN0Y50vAmWfk1jCbpQ1fHdyGZBJVMbg="
	testSig = "b5tkvY+JEanX43hyRNkzZHR1w5GusSPGhvJ2gCKH9BNFGmGb4gIT1ZSNFG/kXWABxvYrAoXe8Ue8kSmohfL8Cg=="
)

func TestReleaseKeysCanBeRead(t *testing.T) { releaseKeys() }

func TestSignedByPython(t *testing.T) {
	k, _ := base64.StdEncoding.DecodeString(testKey)
	keys := []ed25519.PublicKey{k}
	list := []byte(`{"version": "v9.9.9"}`)
	if !signed(list, []byte(testSig+"\n"), keys) {
		t.Fatal("a right signature was refused")
	}
	if signed(append(list, ' '), []byte(testSig), keys) || signed(list, []byte("AAAA"), keys) || signed(list, []byte(testSig), nil) {
		t.Fatal("a wrong signature was taken")
	}
}

// With a key in the program, a release without the right signature is refused, also on the way round GitHub's limit.
func TestUnsignedReleaseIsRefused(t *testing.T) {
	public, private, _ := ed25519.GenerateKey(nil)
	before := keyList
	keyList = "# test\n" + base64.StdEncoding.EncodeToString(public) + "\n"
	defer func() { keyList = before }()
	list := []byte(`{"version":"v2.0.0","sets":{"core":[{"name":"a.zip","bytes":1,"sha256":"` + strings.Repeat("a", 64) + `"}]}}`)
	sum := sha512.Sum512(list)
	right := base64.StdEncoding.EncodeToString(ed25519.Sign(private, append([]byte("Antariksha release file\n"), sum[:]...)))
	for _, c := range []struct {
		name, sig string
		api, ok   bool
	}{{"right", right, true, true}, {"none", "", true, false}, {"wrong", testSig, true, false}, {"limit, right", right, false, true}, {"limit, none", "", false, false}} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch {
			case strings.HasPrefix(r.URL.Path, "/repos/") && c.api:
				w.Write([]byte(`[{"tag_name":"v2.0.0","assets":[{"name":"Antariksha-v2.0.0-parts.json"}]}]`))
			case strings.HasSuffix(r.URL.Path, "/releases/latest"):
				http.Redirect(w, r, "/"+Repo+"/releases/tag/v2.0.0", http.StatusFound)
			case strings.HasSuffix(r.URL.Path, "-parts.json"):
				w.Write(list)
			case strings.HasSuffix(r.URL.Path, ".sig") && c.sig != "":
				w.Write([]byte(c.sig))
			default:
				http.NotFound(w, r)
			}
		}))
		_, err := Source{API: srv.URL, Web: srv.URL}.Latest(context.Background())
		srv.Close()
		if c.ok != (err == nil) || !c.ok && !errors.Is(err, errUnsigned) {
			t.Errorf("%s: %v", c.name, err)
		}
	}
}
