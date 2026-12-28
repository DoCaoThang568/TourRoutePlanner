package tourrouteplanner.controller;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonParser;
import javafx.animation.PauseTransition;
import javafx.concurrent.Worker;
import javafx.scene.control.Alert;
import javafx.scene.layout.StackPane;
import javafx.scene.web.WebEngine;
import javafx.scene.web.WebView;
import javafx.util.Duration;
import netscape.javascript.JSObject;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tourrouteplanner.model.Place;
import tourrouteplanner.model.Route;
import tourrouteplanner.util.Constants;
import tourrouteplanner.util.Messages;
import tourrouteplanner.util.Utils;

import java.net.URL;
import java.util.List;
import java.util.Locale;
import java.util.function.BiConsumer;
import java.util.function.Consumer;

/**
 * Helper class for managing the embedded JavaFX WebView map (Leaflet).
 * Handles map initialization, bidirectional Java-JavaScript communication,
 * markers, route rendering, and GeoJSON/bounding-box highlighting.
 */
public class MapHelper {

    private static final Logger log = LoggerFactory.getLogger(MapHelper.class);
    private static final Gson GSON = new Gson();
    private static final String MAP_HTML_RESOURCE = "/tourrouteplanner/map.html";

    private final StackPane mapPane;
    /** Strong reference prevents WebKit's weak bridge reference from being GC'd. */
    private final MapJsBridge jsBridge;

    private WebView webView;
    private WebEngine webEngine;
    private boolean pageLoaded = false;
    private PauseTransition resizeDebounce;

    /**
     * Public bridge object exposed to JavaScript as {@code window.javaConnector}.
     * Only exposes the exact methods JS needs to call.
     */
    public static class MapJsBridge {
        private final BiConsumer<Double, Double> onMapClick;
        private final Consumer<String> onJsLog;

        public MapJsBridge(BiConsumer<Double, Double> onMapClick, Consumer<String> onJsLog) {
            this.onMapClick = onMapClick;
            this.onJsLog = onJsLog;
        }

        public void handleMapClick(double lat, double lng) {
            if (onMapClick != null) {
                onMapClick.accept(lat, lng);
            }
        }

        public void logFromJs(String message) {
            if (onJsLog != null) {
                onJsLog.accept(message);
            }
        }
    }

    /**
     * Creates a MapHelper using a dedicated JavaScript bridge.
     *
     * @param mapPane    The StackPane container for the WebView map.
     * @param onMapClick Callback invoked with (lat, lng) when user clicks empty map area.
     * @param onJsLog    Callback invoked when JavaScript sends a log message.
     */
    public MapHelper(StackPane mapPane, BiConsumer<Double, Double> onMapClick, Consumer<String> onJsLog) {
        this.mapPane = mapPane;
        this.jsBridge = new MapJsBridge(onMapClick, onJsLog);
    }

    /**
     * Initializes JavaFX WebView and loads map.html from classpath resources.
     *
     * @return true if initialization succeeded, false otherwise.
     */
    public boolean initialize() {
        try {
            webView = new WebView();
            webView.setContextMenuEnabled(false);
            webEngine = webView.getEngine();
            webEngine.setJavaScriptEnabled(true);
            webEngine.setUserAgent(Constants.USER_AGENT);

            // Bind WebView size to container and trigger Leaflet invalidateSize on resize
            webView.prefWidthProperty().bind(mapPane.widthProperty());
            webView.prefHeightProperty().bind(mapPane.heightProperty());

            resizeDebounce = new PauseTransition(Duration.millis(120));
            resizeDebounce.setOnFinished(e -> {
                if (pageLoaded) {
                    executeJavaScript("if (typeof invalidateMapSize === 'function') { invalidateMapSize(); }");
                }
            });
            mapPane.widthProperty().addListener((obs, oldVal, newVal) -> resizeDebounce.playFromStart());
            mapPane.heightProperty().addListener((obs, oldVal, newVal) -> resizeDebounce.playFromStart());

            webEngine.getLoadWorker().stateProperty().addListener((obs, oldState, newState) -> {
                if (newState == Worker.State.SUCCEEDED) {
                    pageLoaded = true;
                    installJsBridge();
                    initializeMapWithApiKey();
                } else if (newState == Worker.State.FAILED) {
                    pageLoaded = false;
                    Throwable ex = webEngine.getLoadWorker().getException();
                    log.error("Failed to load map.html", ex);
                    Utils.showAlert(Alert.AlertType.ERROR, Messages.ALERT_ERROR_TITLE,
                            Messages.ERROR_MAP_INIT_FAILED + (ex != null ? "\n" + ex.getMessage() : ""));
                }
            });

            webEngine.getLoadWorker().exceptionProperty().addListener((obs, oldEx, newEx) -> {
                if (newEx != null) {
                    log.error("WebEngine error: {}", newEx.getMessage(), newEx);
                }
            });

            mapPane.getChildren().setAll(webView);
            loadMapHtml();
            return true;
        } catch (Exception e) {
            log.error("Could not initialize JavaFX WebView map", e);
            Utils.showAlert(Alert.AlertType.ERROR, Messages.ALERT_ERROR_TITLE,
                    Messages.ERROR_MAP_INIT_FAILED + "\n" + e.getMessage());
            return false;
        }
    }

    private void installJsBridge() {
        try {
            Object windowObj = webEngine.executeScript("window");
            if (windowObj instanceof JSObject window) {
                window.setMember("javaConnector", jsBridge);
                log.debug("Installed window.javaConnector bridge");
            } else {
                log.warn("Could not obtain JS window object");
            }
        } catch (Exception e) {
            log.error("Failed to install JS bridge", e);
        }
    }

    private void loadMapHtml() {
        URL mapHtmlUrl = getClass().getResource(MAP_HTML_RESOURCE);
        if (mapHtmlUrl != null) {
            log.info("Loading map from classpath resource: {}", mapHtmlUrl);
            webEngine.load(mapHtmlUrl.toExternalForm());
        } else {
            String errorMessage = "map.html not found on classpath at: " + MAP_HTML_RESOURCE;
            log.error(errorMessage);
            Utils.showAlert(Alert.AlertType.ERROR, Messages.ALERT_ERROR_TITLE, errorMessage);
        }
    }

    private void initializeMapWithApiKey() {
        String maptilerApiKey = Utils.loadConfigProperty(Constants.CONFIG_MAPTILER_KEY);
        if (Utils.isValidApiKey(maptilerApiKey)) {
            String script = String.format(
                    "window.MAPTILER_API_KEY = %s; if (typeof initializeMapWithApiKey === 'function') { initializeMapWithApiKey(false); }",
                    GSON.toJson(maptilerApiKey));
            executeJavaScript(script);
        } else {
            log.info("MapTiler API key not configured; using OpenStreetMap tiles.");
            executeJavaScript(
                    "if (typeof initializeMapWithApiKey === 'function') { initializeMapWithApiKey(true); }");
        }
    }

    /**
     * Executes JavaScript safely in the WebView engine.
     */
    public void executeJavaScript(String script) {
        if (webEngine != null && pageLoaded) {
            try {
                webEngine.executeScript(script);
            } catch (Exception e) {
                log.warn("Error executing JavaScript: {}", e.getMessage());
            }
        } else {
            log.debug("Skipping JavaScript execution, map not ready yet");
        }
    }

    /**
     * Pans map to coordinates with zoom level.
     */
    public void panTo(double latitude, double longitude, int zoomLevel) {
        String script = String.format(Locale.US,
                "if (typeof panTo === 'function') { panTo(%f, %f, %d); }",
                latitude, longitude, zoomLevel);
        executeJavaScript(script);
    }

    /**
     * Zooms map to bounding box.
     */
    public void zoomToBoundingBox(double southLat, double northLat, double westLon, double eastLon) {
        String script = String.format(Locale.US,
                "if (typeof zoomToBoundingBox === 'function') { zoomToBoundingBox(%f, %f, %f, %f); }",
                southLat, northLat, westLon, eastLon);
        executeJavaScript(script);
    }

    /**
     * Highlights a GeoJSON geometry on the map.
     */
    public void highlightGeoJson(String geoJsonString) {
        if (geoJsonString == null || geoJsonString.isBlank()) {
            return;
        }
        try {
            // Re-serialize via Gson to ensure valid, single-line JSON for JS evaluation
            JsonElement parsed = JsonParser.parseString(geoJsonString);
            String safeJson = GSON.toJson(parsed);
            executeJavaScript(String.format(
                    "if (typeof highlightGeoJson === 'function') { highlightGeoJson(%s); }",
                    safeJson));
        } catch (Exception e) {
            log.warn("Invalid GeoJSON passed to highlightGeoJson: {}", e.getMessage());
        }
    }

    /**
     * Highlights a bounding box on the map.
     */
    public void highlightBoundingBox(double southLat, double northLat, double westLon, double eastLon) {
        String script = String.format(Locale.US,
                "if (typeof highlightBoundingBox === 'function') { highlightBoundingBox(%f, %f, %f, %f); }",
                southLat, northLat, westLon, eastLon);
        executeJavaScript(script);
    }

    /**
     * Clears highlight from map.
     */
    public void clearHighlight() {
        executeJavaScript("if (typeof clearHighlight === 'function') { clearHighlight(); }");
    }

    /**
     * Adds a numbered marker to the map.
     */
    public void addMarker(String name, double lat, double lng, String description, int index) {
        String script = String.format(Locale.US,
                "if (typeof addMapMarker === 'function') { addMapMarker(%s, %f, %f, %s, %d); }",
                GSON.toJson(name != null ? name : ""),
                lat,
                lng,
                GSON.toJson(description != null ? description : ""),
                index);
        executeJavaScript(script);
    }

    /**
     * Draws a route on the map.
     */
    public void drawRoute(List<Route.Coordinate> coordinates) {
        drawRoute(coordinates, null);
    }

    /**
     * Draws a multi-segment route on the map, using waypoints (in route order)
     * when available to split segments cleanly between numbered markers.
     */
    public void drawRoute(List<Route.Coordinate> coordinates, List<Place> waypoints) {
        if (coordinates == null || coordinates.isEmpty()) {
            clearRoute();
            return;
        }

        StringBuilder jsRouteArray = new StringBuilder("[");
        boolean first = true;
        for (Route.Coordinate coord : coordinates) {
            if (coord != null) {
                if (!first) {
                    jsRouteArray.append(',');
                }
                jsRouteArray.append(String.format(Locale.US, "{\"lat\":%f,\"lng\":%f}",
                        coord.getLatitude(), coord.getLongitude()));
                first = false;
            }
        }
        jsRouteArray.append(']');

        if (waypoints != null && waypoints.size() > 1) {
            StringBuilder jsWaypointsArray = new StringBuilder("[");
            boolean firstWp = true;
            for (Place wp : waypoints) {
                if (wp != null) {
                    if (!firstWp) {
                        jsWaypointsArray.append(',');
                    }
                    jsWaypointsArray.append(String.format(Locale.US, "{\"lat\":%f,\"lng\":%f}",
                            wp.getLatitude(), wp.getLongitude()));
                    firstWp = false;
                }
            }
            jsWaypointsArray.append(']');
            executeJavaScript(String.format(
                    "if (typeof drawRoute === 'function') { drawRoute(%s, %s); }",
                    jsRouteArray, jsWaypointsArray));
        } else {
            executeJavaScript(String.format(
                    "if (typeof drawRoute === 'function') { drawRoute(%s); }",
                    jsRouteArray));
        }
    }

    /**
     * Clears all markers from map.
     */
    public void clearAllMarkers() {
        executeJavaScript("if (typeof clearAllMarkers === 'function') { clearAllMarkers(); }");
    }

    /**
     * Clears route from map.
     */
    public void clearRoute() {
        executeJavaScript("if (typeof clearRoute === 'function') { clearRoute(); }");
    }

    /**
     * Fits map view to show entire route.
     */
    public void fitToRoute() {
        executeJavaScript("if (typeof fitToRoute === 'function') { fitToRoute(); }");
    }

    /**
     * Refreshes markers for all places with their 1-based route indices.
     */
    public void refreshMarkers(List<Place> places) {
        clearAllMarkers();
        if (places == null) {
            return;
        }
        for (int i = 0; i < places.size(); i++) {
            Place place = places.get(i);
            addMarker(place.getName(), place.getLatitude(), place.getLongitude(), place.getAddress(), i + 1);
        }
    }

    /**
     * Shows selected place on map with appropriate highlighting and zoom.
     */
    public void showPlace(Place place) {
        if (place == null) {
            return;
        }

        String geoJson = place.getGeoJson();
        double[] boundingBox = place.getBoundingBox();

        if (geoJson != null && !geoJson.isBlank()) {
            highlightGeoJson(geoJson);
            if (boundingBox != null && boundingBox.length == 4) {
                zoomToBoundingBox(boundingBox[0], boundingBox[1], boundingBox[2], boundingBox[3]);
            } else {
                panTo(place.getLatitude(), place.getLongitude(), Constants.PLACE_FOCUS_ZOOM);
            }
        } else if (boundingBox != null && boundingBox.length == 4) {
            highlightBoundingBox(boundingBox[0], boundingBox[1], boundingBox[2], boundingBox[3]);
            zoomToBoundingBox(boundingBox[0], boundingBox[1], boundingBox[2], boundingBox[3]);
        } else {
            panTo(place.getLatitude(), place.getLongitude(), Constants.PLACE_FOCUS_ZOOM);
            clearHighlight();
        }
    }

    /**
     * Releases WebView resources cleanly.
     */
    public void shutdown() {
        if (resizeDebounce != null) {
            resizeDebounce.stop();
        }
        pageLoaded = false;
        if (webEngine != null) {
            webEngine.load(null);
        }
        if (mapPane != null && webView != null) {
            mapPane.getChildren().remove(webView);
        }
        webView = null;
        webEngine = null;
        log.info("JavaFX WebView map closed");
    }

    /**
     * Checks if the map page has finished loading.
     */
    public boolean isReady() {
        return webEngine != null && pageLoaded;
    }
}
