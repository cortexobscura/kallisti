package store

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

func TestParseTheme(t *testing.T) {
	for _, raw := range []string{"", `[]`, `true`, `"x"`, `{"Dark":{}}`, `{"dark":null}`, `{"dark":[]}`, `{"dark":{"danger":"#abcdef"}}`, `{"dark":{"--text":"#abcdef"}}`, `{"dark":{"text":null}}`, `{"dark":{"text":42}}`, `{"dark":{},"dark":{}}`, `{"dark":{"text":"#abcdef","text":"#123456"}}`, `{} {}`, strings.Repeat(" ", MaxThemeBytes+1)} {
		t.Run(raw[:min(len(raw), 80)], func(t *testing.T) {
			if _, err := ParseTheme([]byte(raw)); err == nil {
				t.Fatalf("accepted %q", raw)
			}
		})
	}
	for _, color := range []string{"url(x)", "var(--x)", "#abcdef;", "}", "</style>", "#abc", "#12345678", "red", "#gggggg"} {
		raw, _ := json.Marshal(map[string]any{"dark": map[string]string{"text": color}})
		if _, err := ParseTheme(raw); err == nil {
			t.Errorf("accepted %q", color)
		}
	}
	got, err := ParseTheme([]byte(`{"light":{"text":"#ABCDEF"},"dark":{"accent":"#AB1234"}}`))
	if err != nil || string(got) != `{"dark":{"accent":"#ab1234"},"light":{"text":"#abcdef"}}` {
		t.Fatalf("%s %v", got, err)
	}
}

func TestServerTheme(t *testing.T) {
	s := open(t)
	if got, err := s.Theme(); err != nil || string(got) != "null" {
		t.Fatalf("initial: %s %v", got, err)
	}
	first := []byte(`{"dark":{"text":"#ABCDEF","accent":"#123456"}}`)
	if _, err := s.SetTheme(first); err != nil {
		t.Fatal(err)
	}
	first[0] = 'x'
	got, err := s.Theme()
	if err != nil || string(got) != `{"dark":{"accent":"#123456","text":"#abcdef"}}` {
		t.Fatalf("stored: %s %v", got, err)
	}
	got[0] = 'x'
	if _, err := s.SetTheme([]byte(`{"dark":{"text":"bad"}}`)); err == nil {
		t.Fatal("accepted invalid replacement")
	}
	if got, _ := s.Theme(); string(got) != `{"dark":{"accent":"#123456","text":"#abcdef"}}` {
		t.Fatalf("invalid write changed palette: %s", got)
	}
	if _, err := s.SetTheme([]byte(`{"light":{"text":"#112233"}}`)); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.Theme(); string(got) != `{"light":{"text":"#112233"}}` {
		t.Fatalf("replacement retained old tokens: %s", got)
	}
	if _, err := s.SetTheme([]byte("null")); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.Theme(); string(got) != "null" {
		t.Fatalf("removed: %s", got)
	}
}

func TestThemeSurvivesReopen(t *testing.T) {
	path := filepath.Join(t.TempDir(), "theme.db")
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	want := `{"light":{"accent":"#123456"}}`
	if _, err := s.SetTheme([]byte(want)); err != nil {
		s.Close()
		t.Fatal(err)
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	s, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	if got, err := s.Theme(); err != nil || string(got) != want {
		t.Fatalf("reopened: %s %v", got, err)
	}
}
