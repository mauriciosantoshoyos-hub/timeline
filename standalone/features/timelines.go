package features

import (
	"app/internal/core"
	"database/sql"
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// timelinesRoutes registers only authenticated, owner-scoped operations.
func timelinesRoutes() []core.Route {
	return []core.Route{
		{Method: "GET", Path: "/api/timelines", Access: core.User, Handler: list},
		{Method: "POST", Path: "/api/timelines", Access: core.User, Handler: save},
		{Method: "GET", Path: "/api/timelines/{id}", Access: core.User, Handler: load},
		{Method: "PUT", Path: "/api/timelines/{id}", Access: core.User, Handler: save},
		{Method: "DELETE", Path: "/api/timelines/{id}", Access: core.User, Handler: remove},
		{Method: "GET", Path: "/api/timelines/{id}/export", Access: core.User, Handler: load},
	}
}

func date(s string, end bool) (int, bool) {
	sign := 1
	if strings.HasPrefix(s, "-") {
		sign = -1
		s = s[1:]
	}
	parts := strings.Split(s, "-")
	for _, part := range parts {
		if part == "" || strings.Trim(part, "0123456789") != "" {
			return 0, false
		}
	}
	y, e := strconv.Atoi(parts[0])
	y *= sign
	if e != nil || y < -19999 || y > 3000 || len(parts) > 3 {
		return 0, false
	}
	m, day := 1, 1
	if end {
		m = 12
	}
	if len(parts) > 1 {
		m, e = strconv.Atoi(parts[1])
		if e != nil || m < 1 || m > 12 {
			return 0, false
		}
	}
	max := time.Date(y, time.Month(m)+1, 0, 0, 0, 0, 0, time.UTC).Day()
	if end {
		day = max
	}
	if len(parts) > 2 {
		day, e = strconv.Atoi(parts[2])
		if e != nil || day < 1 || day > max {
			return 0, false
		}
	}
	return y*10000 + m*100 + day, true
}

type item struct{ ID, Title, Parent, Start, End, Stage, Status, Notes, Tags, Owner, Color string }

func validate(raw json.RawMessage) (string, error) {
	var keys map[string]json.RawMessage
	if json.Unmarshal(raw, &keys) != nil || keys["name"] == nil || keys["items"] == nil {
		return "", core.Fail(400, "Expected an exported timeline document")
	}
	var doc struct {
		Name  string
		Items []item
	}
	bad := core.Fail(400, "Check name, items and required fields")
	if json.Unmarshal(raw, &doc) != nil || strings.TrimSpace(doc.Name) == "" || len(doc.Name) > 200 || doc.Items == nil {
		return "", bad
	}
	var rows []map[string]json.RawMessage
	if json.Unmarshal(keys["items"], &rows) != nil || len(rows) != len(doc.Items) {
		return "", bad
	}
	for _, row := range rows {
		for _, field := range []string{"id", "title", "start", "end"} {
			if row[field] == nil {
				return "", bad
			}
		}
	}
	all := map[string]item{}
	for _, x := range doc.Items {
		if x.ID == "" || all[x.ID].ID != "" || strings.TrimSpace(x.Title) == "" || len(x.Title) > 500 {
			return "", bad
		}
		all[x.ID] = x
		start, ok := date(x.Start, false)
		end, valid := date(x.End, true)
		if !ok || !valid || end < start {
			return "", core.Fail(400, "Check dates and order (year, year-month or year-month-day).")
		}

	}
	for _, x := range all {
		depth := 1
		for p := x.Parent; p != ""; p = all[p].Parent {
			depth++
			if depth > 3 || all[p].ID == "" {
				return "", core.Fail(400, "Invalid parent: check for missing items, cycles or more than three levels.")
			}
		}
	}
	return doc.Name, nil
}

// save inserts a revision or imports a checked timeline as a new workspace.
func save(a *core.App, w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Payload  json.RawMessage
		Revision int
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<20))
	if dec.Decode(&in) != nil || dec.Decode(new(any)) != io.EOF {
		return core.Fail(400, "Expected a timeline document under 8 MiB")
	}
	name, e := validate(in.Payload)
	if e != nil {
		return e
	}
	uid := core.CurrentUser(r).ID
	tx, e := a.DB.Begin()
	if e != nil {
		return e
	}
	defer tx.Rollback()
	var id int64
	rev := 1
	if r.Method == "POST" {
		res, e := tx.Exec("INSERT INTO timelines(user_id,name,revision) VALUES(?,?,1)", uid, name)
		if e != nil {
			return e
		}
		id, e = res.LastInsertId()
		if e != nil {
			return e
		}
	} else {
		if e = tx.QueryRow("SELECT id,revision FROM timelines WHERE user_id=? AND id=?", uid, r.PathValue("id")).Scan(&id, &rev); e == sql.ErrNoRows {
			return core.Fail(404, "Timeline not found")
		}
		if e != nil {
			return e
		}
		if rev != in.Revision {
			return core.Fail(409, "A newer version exists. Reload before editing.")
		}
		rev++
		if _, e = tx.Exec("UPDATE timelines SET name=?,revision=?,updated=unixepoch() WHERE user_id=? AND id=?", name, rev, uid, id); e != nil {
			return e
		}
	}
	if _, e = tx.Exec("INSERT INTO timeline_versions(user_id,timeline_id,revision,payload) VALUES(?,?,?,?)", uid, id, rev, string(in.Payload)); e != nil {
		return e
	}
	if e = tx.Commit(); e != nil {
		return e
	}
	return core.JSON(w, map[string]any{"id": id, "revision": rev})
}

// list returns metadata only for the signed-in owner's timelines.
func list(a *core.App, w http.ResponseWriter, r *http.Request) error {
	rows, e := a.DB.Query("SELECT id,name,revision FROM timelines WHERE user_id=? ORDER BY updated DESC,id DESC", core.CurrentUser(r).ID)
	if e != nil {
		return e
	}
	defer rows.Close()
	items := []any{}
	for rows.Next() {
		var id, rev int
		var name string
		if e = rows.Scan(&id, &name, &rev); e != nil {
			return e
		}
		items = append(items, map[string]any{"id": id, "name": name, "revision": rev})
	}
	if e = rows.Err(); e != nil {
		return e
	}
	return core.JSON(w, map[string]any{"timelines": items})
}

// load fetches one revision and optionally wraps it in a portable envelope.
func load(a *core.App, w http.ResponseWriter, r *http.Request) error {
	var raw string
	var rev, current int
	e := a.DB.QueryRow(`SELECT v.payload,v.revision,g.revision FROM timeline_versions v JOIN timelines g ON g.id=v.timeline_id AND g.user_id=v.user_id WHERE v.user_id=? AND v.timeline_id=? AND v.revision=coalesce(nullif(?,''),g.revision)`, core.CurrentUser(r).ID, r.PathValue("id"), r.URL.Query().Get("revision")).Scan(&raw, &rev, &current)
	if e == sql.ErrNoRows {
		return core.Fail(404, "Missing timeline revision")
	}
	if e != nil {
		return e
	}
	data := json.RawMessage(raw)
	if strings.HasSuffix(r.URL.Path, "/export") {
		w.Header().Set("Content-Disposition", `attachment; filename="timeline.json"`)
		return core.JSON(w, data)
	}
	return core.JSON(w, map[string]any{"revision": rev, "current": current, "payload": data})
}

// remove deletes the owner's timeline history only at the confirmed revision.
func remove(a *core.App, w http.ResponseWriter, r *http.Request) error {
	uid := core.CurrentUser(r).ID
	id := r.PathValue("id")
	rev, _ := strconv.Atoi(r.URL.Query().Get("revision"))
	res, e := a.DB.Exec("DELETE FROM timelines WHERE user_id=? AND id=? AND revision=?", uid, id, rev)
	if e != nil {
		return e
	}
	if n, _ := res.RowsAffected(); n == 0 {
		var exists int
		if e = a.DB.QueryRow("SELECT count(*) FROM timelines WHERE user_id=? AND id=?", uid, id).Scan(&exists); e != nil {
			return e
		}
		if exists == 0 {
			return core.Fail(404, "Timeline not found")
		}
		return core.Fail(409, "Timeline changed; reload first")
	}
	return core.JSON(w, map[string]bool{"ok": true})
}
