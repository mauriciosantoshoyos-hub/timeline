package features_test

import (
	"app/features"
	"app/internal/coretest"
	"app/migrations"
	"fmt"
	"reflect"
	"testing"
)

func TestWorkspace(t *testing.T) {
	s := coretest.New(t, migrations.FS, features.Routes())
	s.CheckAccess()
	a, b := s.SignUp("ann", false), s.SignUp("bob", false)
	data := map[string]any{"name": "Test", "items": []any{map[string]any{"id": "a", "title": "One", "start": "-5", "end": "10", "tags": "art"}}}
	in := map[string]any{"payload": data}
	base := "/api/timelines"
	id := a.Do("POST", base, in, 200)["id"]
	path := fmt.Sprint(base, "/", id)
	b.Do("GET", path, nil, 404)
	b.Do("PUT", path, in, 404)
	b.Do("DELETE", path+"?revision=1", nil, 404)
	in["revision"] = 1
	data["name"] = "Updated"
	a.Do("PUT", path, in, 200)
	a.Do("PUT", path, in, 409)
	if !reflect.DeepEqual(a.Do("GET", path, nil, 200)["payload"], data) {
		t.Fatal("roundtrip")
	}
	a.Do("GET", path+"?revision=1", nil, 200)
	a.Do("DELETE", path+"?revision=1", nil, 409)
	a.Do("DELETE", path+"?revision=2", nil, 200)
	a.Do("GET", path, nil, 404)
	item := data["items"].([]any)[0].(map[string]any)
	item["parent"] = "a"
	a.Do("POST", base, in, 400)
	delete(item, "parent")
	item["end"] = "-6"
	a.Do("POST", base, in, 400)
	data["name"] = ""
	a.Do("POST", base, in, 400)
}
