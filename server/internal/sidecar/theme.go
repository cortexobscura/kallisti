package sidecar

import (
	"encoding/json"
	"log/slog"

	"kallisti.chat/server/internal/mumble"
)

func (c *Conn) setTheme(id mumble.Identity, raw json.RawMessage) {
	if c.hub.voice == nil || !id.Registered || !c.hub.voice.IsAdmin(id.Session) {
		c.manageError("only admins change the theme")
		return
	}
	c.hub.themeMu.Lock()
	defer c.hub.themeMu.Unlock()
	palette, err := c.hub.store.SetTheme(raw)
	if err != nil {
		c.manageError("cannot save the theme: use supported color names and six-digit hex colors")
		return
	}
	c.hub.broadcast(map[string]any{"type": "theme", "theme": palette})
}

func (h *Hub) theme() json.RawMessage {
	palette, err := h.store.Theme()
	if err != nil {
		slog.Error("server theme", "err", err)
		return json.RawMessage("null")
	}
	return palette
}

// sendThemeReady refreshes the palette while ordering ready with theme broadcasts.
// a snapshot built before a save must never overwrite its newer event on the client.
func (c *Conn) sendThemeReady(ready map[string]any) {
	c.hub.themeMu.Lock()
	defer c.hub.themeMu.Unlock()
	ready["theme"] = c.hub.theme()
	c.send(ready)
}
