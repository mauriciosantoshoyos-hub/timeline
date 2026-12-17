package core

import (
	"database/sql"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"time"

	_ "github.com/mattn/go-sqlite3"
)

func openDB(dir string) (*sql.DB, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	q := url.Values{"_journal_mode": {"WAL"}, "_busy_timeout": {"5000"}, "_foreign_keys": {"on"},
		"_synchronous": {"NORMAL"}, "_txlock": {"immediate"}}
	db, err := sql.Open("sqlite3", "file:"+filepath.Join(dir, "app.db")+"?"+q.Encode())
	if err != nil {
		return nil, err
	}
	if err := db.Ping(); err != nil {
		db.Close()
		return nil, err
	}
	return db, nil
}

// migrate applies each new *.sql file once, in name order, each in its own transaction.
func migrate(db *sql.DB, set string, files fs.FS) error {
	if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
		name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL DEFAULT (unixepoch()))`); err != nil {
		return err
	}
	names, err := fs.Glob(files, "*.sql")
	if err != nil {
		return err
	}
	for _, name := range names {
		if err := applyOne(db, set+"/"+name, files, name); err != nil {
			return fmt.Errorf("migration %s/%s: %w", set, name, err)
		}
	}
	return nil
}

func applyOne(db *sql.DB, key string, files fs.FS, name string) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var one int
	err = tx.QueryRow("SELECT 1 FROM schema_migrations WHERE name = ?", key).Scan(&one)
	if err == nil {
		return nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	body, err := fs.ReadFile(files, name)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(string(body)); err != nil {
		return err
	}
	if _, err := tx.Exec("INSERT INTO schema_migrations(name) VALUES (?)", key); err != nil {
		return err
	}
	return tx.Commit()
}

const keepBackups = 10

func stamp() string { return time.Now().UTC().Format("20060102-150405.000") }

// Backup writes a consistent copy to DATA_DIR/backups, even while the server
// runs, and keeps the newest ones. It returns the file name.
func (a *App) Backup() (string, error) {
	dir := filepath.Join(a.Config.DataDir, "backups")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	name := stamp() + ".db"
	if _, err := a.DB.Exec("VACUUM INTO ?", filepath.Join(dir, name)); err != nil {
		return "", err
	}
	old, err := filepath.Glob(filepath.Join(dir, "*.db")) // sorted, oldest first
	if err != nil {
		return "", err
	}
	for len(old) > keepBackups {
		if err := os.Remove(old[0]); err != nil {
			return "", err
		}
		old = old[1:]
	}
	return name, nil
}

// BackupTo streams a consistent copy to w.
func (a *App) BackupTo(w io.Writer) error {
	dir, err := os.MkdirTemp(a.Config.DataDir, "stream-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	file := filepath.Join(dir, "copy.db")
	if _, err := a.DB.Exec("VACUUM INTO ?", file); err != nil {
		return err
	}
	f, err := os.Open(file)
	if err != nil {
		return err
	}
	defer f.Close()
	_, err = io.Copy(w, f)
	return err
}

// Restore replaces the database in dataDir. The server must be stopped. name
// is a file in DATA_DIR/backups, or "-" for in. The copy is checked before
// anything is replaced, and the current database is kept as a backup.
func Restore(dataDir, name string, in io.Reader) error {
	if name != "-" {
		f, err := os.Open(filepath.Join(dataDir, "backups", filepath.Base(name)))
		if err != nil {
			return err
		}
		defer f.Close()
		in = f
	}
	if err := os.MkdirAll(filepath.Join(dataDir, "backups"), 0o700); err != nil {
		return err
	}
	next := filepath.Join(dataDir, "restore.tmp")
	out, err := os.OpenFile(next, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer os.Remove(next)
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	if err := out.Close(); err != nil {
		return err
	}
	if err := checkCopy(next); err != nil {
		return fmt.Errorf("not a usable backup: %w", err)
	}
	live := filepath.Join(dataDir, "app.db")
	if _, err := os.Stat(live); err == nil {
		db, err := openDB(dataDir)
		if err != nil {
			return err
		}
		_, err = db.Exec("VACUUM INTO ?", filepath.Join(dataDir, "backups", stamp()+"-before-restore.db"))
		db.Close()
		if err != nil {
			return err
		}
	}
	for _, suffix := range []string{"-wal", "-shm"} {
		if err := os.Remove(live + suffix); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return err
		}
	}
	return os.Rename(next, live)
}

func checkCopy(file string) error {
	db, err := sql.Open("sqlite3", "file:"+file+"?mode=ro&immutable=1")
	if err != nil {
		return err
	}
	defer db.Close()
	var result string
	if err := db.QueryRow("PRAGMA integrity_check").Scan(&result); err != nil {
		return err
	}
	if result != "ok" {
		return errors.New(result)
	}
	var n int
	return db.QueryRow("SELECT count(*) FROM schema_migrations").Scan(&n)
}
