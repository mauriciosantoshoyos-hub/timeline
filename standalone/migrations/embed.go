// Package migrations holds this app's SQL, applied in file name order.
package migrations

import "embed"

//go:embed *.sql
var FS embed.FS
