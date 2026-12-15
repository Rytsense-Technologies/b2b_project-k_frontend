/**
 * FE-19: portal styles, loaded by each portal shell (and the watch / 404 pages) instead of the root
 * layout, so the sign-in, activation and password pages no longer download ~370 KB of portal CSS.
 * Every rule here is scoped to the app shell or portal classes; keep this order (accents after the
 * portal sheets, as before).
 */
// Shared module-page kit for every portal (design-system.md §4b).
import './student-portal.css';
import './superadmin-universities.css';
import './superadmin-colleges.css';
import './portal-modules.css';
import './portal-superadmin.css';
import './portal-admin.css';
import './portal-faculty.css';
import './video-timeline.css';
// Dual-tone accent layer (teal structure + Amber 700 accents) — must stay last.
import './quirri-accents.css';
import './data-viz.css';
import './module-analytics.css';
import './portal-b2c.css';
