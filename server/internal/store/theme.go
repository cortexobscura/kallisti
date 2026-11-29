package store

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strings"
)

const themeTable = `CREATE TABLE IF NOT EXISTS server_theme (id INTEGER PRIMARY KEY CHECK (id = 1), palette TEXT NOT NULL)`

const MaxThemeBytes = 4096

var themeHex = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

func themeToken(token string) bool {
	switch token {
	case "bg-rail", "bg-sidebar", "bg-main", "bg-input", "bg-hover", "bg-active", "bg-menu", "text", "text-strong", "text-muted", "text-faint", "link", "accent", "accent-strong", "border", "border-subtle", "text-on-accent", "badge", "highlight", "mention":
		return true
	}
	return false
}

// themeObject rejects duplicate keys as well as non-object values.
func themeObject(raw []byte) (map[string]json.RawMessage, error) {
	d := json.NewDecoder(bytes.NewReader(raw))
	token, err := d.Token()
	if err != nil || token != json.Delim('{') {
		return nil, errors.New("theme must contain objects")
	}
	fields := make(map[string]json.RawMessage)
	for d.More() {
		token, err := d.Token()
		if err != nil {
			return nil, err
		}
		key, ok := token.(string)
		if !ok {
			return nil, errors.New("invalid theme key")
		}
		if _, exists := fields[key]; exists {
			return nil, errors.New("duplicate theme key")
		}
		var value json.RawMessage
		if err := d.Decode(&value); err != nil {
			return nil, err
		}
		fields[key] = value
	}
	if _, err := d.Token(); err != nil {
		return nil, err
	}
	if _, err := d.Token(); err != io.EOF {
		return nil, errors.New("trailing theme data")
	}
	return fields, nil
}

// validates and canonicalizes a palette; null removes it. only color
// literals are accepted, never css. clients additionally enforce contrast.
func ParseTheme(raw []byte) (json.RawMessage, error) {
	if len(raw) == 0 || len(raw) > MaxThemeBytes {
		return nil, errors.New("invalid theme size")
	}
	if bytes.Equal(bytes.TrimSpace(raw), []byte("null")) {
		return json.RawMessage("null"), nil
	}
	modes, err := themeObject(raw)
	if err != nil {
		return nil, err
	}
	out := make(map[string]map[string]string)
	for mode, value := range modes {
		if mode != "dark" && mode != "light" {
			return nil, errors.New("unknown theme mode")
		}
		colors, err := themeObject(value)
		if err != nil {
			return nil, err
		}
		if len(colors) > 20 {
			return nil, errors.New("too many theme colors")
		}
		out[mode] = make(map[string]string)
		for token, value := range colors {
			var color string
			if !themeToken(token) || json.Unmarshal(value, &color) != nil || !themeHex.MatchString(color) {
				return nil, fmt.Errorf("invalid theme color %q", token)
			}
			out[mode][token] = strings.ToLower(color)
		}
	}
	return json.Marshal(out)
}

// atomically replaces the palette and returns its normalized json.
func (s *Store) SetTheme(raw []byte) (json.RawMessage, error) {
	palette, err := ParseTheme(raw)
	if err != nil {
		return nil, err
	}
	if string(palette) == "null" {
		_, err = s.db.Exec(`DELETE FROM server_theme`)
	} else {
		_, err = s.db.Exec(`INSERT INTO server_theme (id, palette) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET palette = excluded.palette`, string(palette))
	}
	return palette, err
}

// returns a fresh palette, or json null when no palette is set.
func (s *Store) Theme() (json.RawMessage, error) {
	var raw string
	err := s.db.QueryRow(`SELECT palette FROM server_theme WHERE id = 1`).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return json.RawMessage("null"), nil
	}
	if err != nil {
		return nil, err
	}
	return ParseTheme([]byte(raw))
}
