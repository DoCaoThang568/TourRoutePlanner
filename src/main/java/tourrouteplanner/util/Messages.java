package tourrouteplanner.util;

/**
 * Centralized UI messages and strings for the application.
 * Enables easier localization and consistent messaging.
 */
public final class Messages {

    private Messages() {
        // Prevent instantiation
    }

    // ==================== Status Bar Messages ====================

    public static final String STATUS_READY = "Ready";
    public static final String STATUS_SEARCHING = "Searching...";
    public static final String STATUS_REVERSE_GEOCODING = "Looking up address...";
    public static final String STATUS_LOADING_MAP = "Loading map...";
    public static final String STATUS_CALCULATING_ROUTE = "Calculating route...";
    public static final String STATUS_OPTIMIZING_ROUTE = "Finding optimal route...";
    public static final String STATUS_ROUTE_FOUND = "Route found successfully!";
    public static final String STATUS_OPTIMAL_ROUTE_FOUND = "Optimal route found!";
    public static final String STATUS_SAVING = "Saving...";
    public static final String STATUS_LOADING = "Loading...";
    public static final String STATUS_CLEARED = "All places cleared.";
    public static final String STATUS_DARK_MODE = "Switched to dark mode";
    public static final String STATUS_LIGHT_MODE = "Switched to light mode";
    public static final String STATUS_AT_FIRST = "This place is already at the first position.";
    public static final String STATUS_AT_LAST = "This place is already at the last position.";

    // ==================== Alert Titles ====================

    public static final String ALERT_INFO_TITLE = "Information";
    public static final String ALERT_WARNING_TITLE = "Warning";
    public static final String ALERT_ERROR_TITLE = "Error";
    public static final String ALERT_CONFIRM_TITLE = "Confirm";
    public static final String ALERT_ABOUT_TITLE = "About " + Constants.APP_NAME;

    // ==================== Error Messages ====================

    public static final String ERROR_SEARCH_FAILED = "Could not perform search: ";
    public static final String ERROR_ROUTE_FAILED = "Could not find route for selected places.";
    public static final String ERROR_ROUTE_CONNECT = "Error connecting to routing service: ";
    public static final String ERROR_SAVE_FAILED = "Could not save route. Please check file permissions.";
    public static final String ERROR_LOAD_FAILED = "Could not load route data from selected file.";
    public static final String ERROR_REVERSE_GEOCODE_FAILED = "Could not find information for clicked location.";
    public static final String ERROR_REVERSE_GEOCODE_ERROR = "Error getting address: ";
    public static final String ERROR_MIN_PLACES = "At least 2 places are required to find a route.";
    public static final String ERROR_MAP_INIT_FAILED = "Could not initialize map view.";
    public static final String ERROR_SELECT_REMOVE = "Please select a place to remove.";
    public static final String ERROR_NO_ROUTE_TO_SAVE = "No route to save.";

    // ==================== Warning / Confirmation Messages ====================

    public static final String WARN_PLACE_EXISTS = "This place is already in the route.";
    public static final String WARN_CLEAR_ALL = "Are you sure you want to remove all places from the route?";

    // ==================== Success Messages ====================

    public static final String SUCCESS_ROUTE_SAVED = "Route saved successfully.";
    public static final String SUCCESS_ROUTE_LOADED = "Route loaded successfully.";

    // ==================== Tooltips ====================

    public static final String TOOLTIP_DARK_MODE = "Switch to dark mode";
    public static final String TOOLTIP_LIGHT_MODE = "Switch to light mode";

    // ==================== Route Info Format ====================

    public static final String ROUTE_INFO_SUMMARY = "Total distance: %.2f km | Estimated time: %s";
    public static final String ROUTE_INFO_DIRECTIONS_HEADER = "\n\nDetailed directions:\n";

    // ==================== File Dialog ====================

    public static final String DIALOG_SAVE_TITLE = "Save Route to JSON File";
    public static final String DIALOG_LOAD_TITLE = "Load Route from JSON File";
    public static final String DIALOG_FILTER_JSON = "JSON Files (*.json)";
    public static final String DIALOG_FILTER_ALL = "All Files (*.*)";

    // ==================== About Dialog ====================

    public static final String ABOUT_CONTENT = String.format(
            "%s v%s\n\n" +
                    "A tour route planning application with interactive maps.\n\n" +
                    "Technologies: JavaFX, WebView, Leaflet, OSRM, Nominatim\n\n" +
                    "GitHub: %s",
            Constants.APP_NAME, Constants.APP_VERSION, Constants.GITHUB_URL);
}
