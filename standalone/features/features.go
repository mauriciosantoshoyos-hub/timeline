// Package features holds everything specific to this app, one file per feature.
package features

import "app/internal/core"

// Routes lists every feature's routes. new_feature.sh adds lines at the marker.
func Routes() []core.Route {
	var all []core.Route
	all = append(all, timelinesRoutes()...)
	// feature-routes
	return all
}
