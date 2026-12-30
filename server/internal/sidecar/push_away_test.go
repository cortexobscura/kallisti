package sidecar

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"sync"
	"testing"
	"time"

	"kallisti.chat/server/internal/mumble"
	"kallisti.chat/server/internal/push"
	"kallisti.chat/server/internal/store"
)

// setAwayAs is a client saying that it had no input for a while (or again).
func setAwayAs(c *Conn, on bool) { c.Handle(fmt.Appendf(nil, `{"type":"away","on":%v}`, on)) }

// Who counts as gone for push: nobody at any session, in no Mumble client
// and in no voice call. alice (40) is mentioned each time.
func TestPushesToUsersWhoAreAway(t *testing.T) {
	const active, idle = false, true
	for _, c := range []struct {
		what     string
		sessions []bool // her web sessions: away or not
		online   bool   // connected to the voice server
		here     bool   // in a Mumble client or a voice call (see Voice.Online)
		status   string // as she chose it
		want     bool
	}{
		{what: "no connection", want: true},
		{what: "active desktop", sessions: []bool{active}, online: true},
		{what: "idle desktop only", sessions: []bool{idle}, online: true, want: true},
		{what: "idle and active desktop", sessions: []bool{idle, active}, online: true},
		{what: "active and idle desktop", sessions: []bool{active, idle}, online: true},
		{what: "two idle desktops", sessions: []bool{idle, idle}, online: true, want: true},
		{what: "idle by hand, active", sessions: []bool{active}, online: true, status: "idle"},
		{what: "idle by hand, away", sessions: []bool{idle}, online: true, status: "idle", want: true},
		{what: "Mumble with an idle web session, or a call without input", sessions: []bool{idle}, online: true, here: true},
		{what: "Mumble only", online: true, here: true},
		{what: "a web session not ready yet", online: true},
		{what: "do not disturb, away", sessions: []bool{idle}, online: true, status: "dnd"},
		{what: "do not disturb, no connection", status: "dnd"},
		{what: "a session that just closed", sessions: []bool{idle}, want: true},
	} {
		t.Run(c.what, func(t *testing.T) {
			h, v, mod, _, pushes := pushHub(t)
			h.store.SetUserStatus(40, store.UserStatus{Status: c.status})
			for i, away := range c.sessions {
				conn := joinAs(t, h, mumble.Identity{Session: uint32(50 + i), Name: "alice", Registered: true, UserID: 40})
				if away {
					setAwayAs(conn, true)
				}
			}
			online := map[uint32]OnlineUser{10: {"mod", 1, false}}
			if c.online {
				online[40] = OnlineUser{"alice", 50, c.here}
			}
			v.setOnline(online)
			drain(h.all()...)
			url := post(t, h, mod, h.channels[0].ID, `"text":"@alice hi"`)
			var want []string
			if c.want {
				want = []string{"alice: Mention in #general from mod " + url}
			}
			if got := pushes(); !slices.Equal(got, want) {
				t.Errorf("got %q, want %q", got, want)
			}
		})
	}
}

// Back from away, or the active session gone: the next message goes by that.
func TestPushesFollowAway(t *testing.T) {
	h, v, mod, _, pushes := pushHub(t)
	v.setOnline(map[uint32]OnlineUser{10: {"mod", 1, false}, 40: {"alice", 50, false}})
	desktop := joinAs(t, h, mumble.Identity{Session: 50, Name: "alice", Registered: true, UserID: 40})
	laptop := joinAs(t, h, mumble.Identity{Session: 51, Name: "alice", Registered: true, UserID: 40})
	check := func(what string, want int) {
		t.Helper()
		drain(h.all()...)
		post(t, h, mod, h.channels[0].ID, `"text":"@alice hi"`)
		if got := pushes(); len(got) != want {
			t.Errorf("%s: got %q, want %d", what, got, want)
		}
	}
	setAwayAs(desktop, true)
	check("one of two away", 0)
	setAwayAs(laptop, true)
	check("both away", 1)
	setAwayAs(laptop, false)
	check("one is back", 0)
	laptop.Close()
	check("the active one closed", 1)
}

// awayPushSender answers per endpoint (else 201), once released.
type awayPushSender struct {
	status map[string]int
	gate   chan struct{} // nil: at once
}

func (s awayPushSender) Send(_ context.Context, sub store.PushSubscription, _ []byte, _ string) (int, error) {
	if s.gate != nil {
		<-s.gate
	}
	if st, ok := s.status[sub.Endpoint]; ok {
		return st, nil
	}
	return http.StatusCreated, nil
}

// The user's own pages hear which browsers a message was pushed to, so
// that an idle page is quiet for a push of its own browser and for nothing
// else (see lib/pushHold in the web client).
func TestPushedIsToldToTheUsersPages(t *testing.T) {
	const phone, desktop = "https://fcm.googleapis.com/alice", "https://fcm.googleapis.com/desktop"
	hub := func(t *testing.T, sender awayPushSender, workers, size int) (h *Hub, mod, alice *Conn, wait func()) {
		h, v, mod, _, _ := pushHub(t)
		v.setOnline(map[uint32]OnlineUser{10: {"mod", 1, false}, 40: {"alice", 50, false}})
		svc := &push.Service{Store: h.store, Sender: sender, Now: h.now}
		svc.Start(workers, size)
		stop := sync.OnceFunc(svc.Stop)
		t.Cleanup(stop)
		h.Push = svc.Notify
		alice = joinAs(t, h, mumble.Identity{Session: 50, Name: "alice", Registered: true, UserID: 40})
		setAwayAs(alice, true)
		drain(h.all()...)
		return h, mod, alice, stop
	}
	// alice's events for a mention: the message, then the pushed ones until
	// nothing comes for a while.
	events := func(t *testing.T, h *Hub, mod, alice *Conn) (id float64, pushed []string) {
		t.Helper()
		mod.Handle(fmt.Appendf(nil, `{"type":"send","channel":%d,"text":"@alice hi"}`, h.channels[0].ID))
		if m := next(t, alice); m["type"] != "message" {
			t.Fatalf("first %v", m)
		} else {
			id = m["message"].(map[string]any)["id"].(float64)
		}
		for {
			select {
			case raw := <-alice.Outbox():
				pushed = append(pushed, string(raw))
			case <-time.After(200 * time.Millisecond):
				slices.Sort(pushed)
				return id, pushed
			}
		}
	}
	want := func(id float64, endpoint string) string {
		return fmt.Sprintf(`{"type":"pushed","message":%d,"endpoint":"%s"}`, int64(id), endpoint)
	}
	subscribe := func(t *testing.T, h *Hub, p store.PushSubscription) {
		t.Helper()
		p.P256dh, p.Auth = "p", "a"
		if err := h.store.SetPushSubscription("s1", p, clock); err != nil {
			t.Fatal(err)
		}
	}

	t.Run("each browser it went to, after the message, once a minute", func(t *testing.T) {
		h, mod, alice, _ := hub(t, awayPushSender{}, 1, 9)
		subscribe(t, h, store.PushSubscription{Endpoint: desktop})
		id, got := events(t, h, mod, alice)
		if !slices.Equal(got, []string{want(id, phone), want(id, desktop)}) {
			t.Errorf("got %q", got)
		}
		if mine := len(mod.Outbox()); mine != 1 { // its own message
			t.Errorf("the author has %d events", mine)
		}
		// The next one in the minute is dropped: the page is not told.
		if _, got := events(t, h, mod, alice); len(got) != 0 {
			t.Errorf("in the same minute: %q", got)
		}
	})
	t.Run("not one that keeps the chat quiet, blocked the author or failed", func(t *testing.T) {
		h, mod, alice, _ := hub(t, awayPushSender{status: map[string]int{"https://fcm.googleapis.com/down": 503, "https://fcm.googleapis.com/gone": 410}}, 1, 9)
		subscribe(t, h, store.PushSubscription{Endpoint: desktop, Quiet: []int64{h.channels[0].ID}})
		subscribe(t, h, store.PushSubscription{Endpoint: "https://fcm.googleapis.com/blocks", Blocked: []string{"mod"}})
		subscribe(t, h, store.PushSubscription{Endpoint: "https://fcm.googleapis.com/down"})
		subscribe(t, h, store.PushSubscription{Endpoint: "https://fcm.googleapis.com/gone"})
		if id, got := events(t, h, mod, alice); !slices.Equal(got, []string{want(id, phone)}) {
			t.Errorf("got %q", got)
		}
	})
	t.Run("only those on all messages for a message that pings nobody", func(t *testing.T) {
		h, mod, alice, _ := hub(t, awayPushSender{}, 1, 9)
		general := h.channels[0].ID
		subscribe(t, h, store.PushSubscription{Endpoint: desktop, All: []int64{general}})
		mod.Handle(fmt.Appendf(nil, `{"type":"send","channel":%d,"text":"lunch?"}`, general))
		id := next(t, alice)["message"].(map[string]any)["id"].(float64)
		if m := next(t, alice); m["type"] != "pushed" || m["message"] != id || m["endpoint"] != desktop {
			t.Errorf("got %v", m)
		}
		time.Sleep(50 * time.Millisecond)
		empty(t, alice)
	})
	t.Run("active on another device", func(t *testing.T) {
		h, mod, alice, _ := hub(t, awayPushSender{}, 1, 9)
		joinAs(t, h, mumble.Identity{Session: 51, Name: "alice", Registered: true, UserID: 40})
		drain(h.all()...)
		if _, got := events(t, h, mod, alice); len(got) != 0 {
			t.Errorf("got %q", got)
		}
	})
	t.Run("full queue", func(t *testing.T) {
		h, mod, alice, _ := hub(t, awayPushSender{}, 0, 0) // no worker, no room
		if _, got := events(t, h, mod, alice); len(got) != 0 {
			t.Errorf("got %q", got)
		}
	})
	t.Run("not before the push service took it", func(t *testing.T) {
		gate := make(chan struct{})
		h, mod, alice, _ := hub(t, awayPushSender{gate: gate}, 1, 9)
		id, got := events(t, h, mod, alice)
		if len(got) != 0 {
			t.Errorf("too early: %q", got)
		}
		close(gate)
		if m := next(t, alice); m["type"] != "pushed" || m["message"] != id {
			t.Errorf("got %v", m)
		}
	})
}

// away may change and connections close while messages are pushed.
func TestPushesWhileAwayChanges(t *testing.T) {
	h, v, _, _, _ := pushHub(t)
	v.setOnline(map[uint32]OnlineUser{40: {"alice", 50, false}})
	h.Push = func(_ string, n push.Note) { n.Sent("https://fcm.googleapis.com/alice") }
	var wg sync.WaitGroup
	wg.Go(func() {
		for i := range 50 {
			c := h.Connect()
			c.SetIdentity(mumble.Identity{Session: uint32(50 + i), Name: "alice", Registered: true, UserID: 40})
			setAwayAs(c, true)
			setAwayAs(c, false)
			c.Close()
		}
	})
	wg.Go(func() {
		m := store.Message{ID: 1, Author: "mod", Verified: true, AuthorID: new(uint32(10)), Text: "@alice hi"}
		for range 200 {
			h.pushFor(chat{id: h.channels[0].ID}, m)
		}
	})
	wg.Wait()
}
