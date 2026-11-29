package sidecar

import (
	"testing"

	"kallisti.chat/server/internal/mumble"
)

func TestTheme(t *testing.T) {
	h := newHub(t, "general")
	h.SetVoice(&fakeVoice{}, "")
	admin := h.Connect()
	t.Cleanup(admin.Close)
	admin.SetIdentity(mumble.Identity{Session: 1, Name: "admin", Registered: true, UserID: 1})
	if m := next(t, admin); m["type"] != "ready" || m["theme"] != nil {
		t.Fatalf("initial %v", m)
	}
	bob := readyAs(t, h, 2, "bob")
	for _, raw := range []string{`{"type":"set-theme","theme":{"dark":{"text":"#ABCDEF"}}}`, `{"type":"set-theme","theme":null}`} {
		bob.Handle([]byte(raw))
		if m := next(t, bob); m["type"] != "error" {
			t.Fatalf("unauthorized: %v", m)
		}
	}
	for _, raw := range []string{`{"type":"set-theme"}`, `{"type":"set-theme","theme":{"dark":{"text":"url(x)"}}}`} {
		admin.Handle([]byte(raw))
		if m := next(t, admin); m["type"] != "error" {
			t.Fatalf("invalid: %v", m)
		}
	}
	if len(bob.out) != 0 {
		t.Fatal("failure broadcast an event")
	}
	admin.Handle([]byte(`{"type":"set-theme","theme":{"dark":{"text":"#ABCDEF"}}}`))
	for _, c := range []*Conn{admin, bob} {
		m := next(t, c)
		if m["type"] != "theme" || m["theme"].(map[string]any)["dark"].(map[string]any)["text"] != "#abcdef" {
			t.Fatalf("saved %v", m)
		}
	}
	late := h.Connect()
	t.Cleanup(late.Close)
	late.SetIdentity(mumble.Identity{Session: 3, Name: "late"})
	if m := next(t, late); m["theme"] == nil {
		t.Fatal("theme missing from ready")
	}
	admin.Handle([]byte(`{"type":"set-theme","theme":null}`))
	for _, c := range []*Conn{admin, bob} {
		if m := next(t, c); m["type"] != "theme" || m["theme"] != nil {
			t.Fatalf("removed %v", m)
		}
	}
}

func TestThemeAuthorization(t *testing.T) {
	for _, tc := range []struct {
		name       string
		voice      bool
		registered bool
		session    uint32
	}{
		{"guest", true, false, 1}, {"non-admin", true, true, 2}, {"murmur", false, true, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h := newHub(t, "general")
			if tc.voice {
				h.SetVoice(&fakeVoice{}, "")
			}
			c := h.Connect()
			t.Cleanup(c.Close)
			c.setTheme(mumble.Identity{Session: tc.session, Registered: tc.registered}, []byte(`{"dark":{}}`))
			if m := next(t, c); m["type"] != "error" {
				t.Fatalf("accepted: %v", m)
			}
			if got, _ := h.store.Theme(); string(got) != "null" {
				t.Fatalf("stored %s", got)
			}
		})
	}
}

func TestAgentCannotSetTheme(t *testing.T) {
	h := newHub(t, "general")
	h.SetVoice(&fakeVoice{}, "")
	srv := agentServer(t, h)
	for _, path := range []string{"/api/agent/set-theme", "/api/agent/theme"} {
		code, _ := agentCall(t, srv, "POST", path, "w", map[string]any{"type": "set-theme", "theme": map[string]any{"dark": map[string]string{"text": "#ffffff"}}})
		if code != 404 {
			t.Fatalf("agent endpoint %s: %d", path, code)
		}
	}
	if got, _ := h.store.Theme(); string(got) != "null" {
		t.Fatalf("agent changed theme: %s", got)
	}
}

func TestThemeReadyRefreshesOldSnapshot(t *testing.T) {
	h := newHub(t, "general")
	c := h.Connect()
	t.Cleanup(c.Close)
	stale := map[string]any{"type": "ready", "theme": nil}
	if _, err := h.store.SetTheme([]byte(`{"dark":{"accent":"#abcdef"}}`)); err != nil {
		t.Fatal(err)
	}
	c.sendThemeReady(stale)
	m := next(t, c)
	if m["theme"].(map[string]any)["dark"].(map[string]any)["accent"] != "#abcdef" {
		t.Fatalf("stale ready: %v", m)
	}
}
