package auth

import (
	"encoding/json"
	"net/http"
	"testing"
)

func TestServerTheme(t *testing.T) {
	a, srv := setup(t)
	for _, raw := range []string{"null", `{"dark":{"accent":"#AABBCC"}}`, "null"} {
		if _, err := a.Store.SetTheme([]byte(raw)); err != nil {
			t.Fatal(err)
		}
		resp, err := http.Get(srv.URL + "/api/server")
		if err != nil {
			t.Fatal(err)
		}
		var body map[string]json.RawMessage
		err = json.NewDecoder(resp.Body).Decode(&body)
		resp.Body.Close()
		if err != nil {
			t.Fatal(err)
		}
		want, _ := a.Store.Theme()
		if resp.StatusCode != 200 || resp.Header.Get("Cache-Control") != "no-store" || string(body["theme"]) != string(want) {
			t.Fatalf("response: %d %s want %s", resp.StatusCode, body["theme"], want)
		}
	}
}
