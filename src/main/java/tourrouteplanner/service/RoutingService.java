package tourrouteplanner.service;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tourrouteplanner.model.Place;
import tourrouteplanner.model.Route;
import tourrouteplanner.model.Route.Coordinate;
import tourrouteplanner.util.Constants;
import tourrouteplanner.util.InstructionFormatter;
import tourrouteplanner.util.Utils;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

/**
 * Service for routing operations using the OSRM API.
 * Supports both fixed-order routing (/route/v1) and TSP order optimization (/trip/v1).
 */
public class RoutingService implements IRoutingService {

    private static final Logger log = LoggerFactory.getLogger(RoutingService.class);

    private final HttpClient httpClient;
    private final String osrmServerUrl;
    private final InstructionFormatter instructionFormatter;
    private volatile Route lastRoute;

    /**
     * Creates a RoutingService configured from config.properties (or public OSRM default).
     */
    public RoutingService() {
        this(Utils.loadConfigProperty(Constants.CONFIG_OSRM_URL, Constants.DEFAULT_OSRM_URL));
    }

    /**
     * Creates a RoutingService pointing at the specified base URL.
     */
    public RoutingService(String osrmServerUrl) {
        this.osrmServerUrl = Utils.stripTrailingSlashes(osrmServerUrl);
        this.instructionFormatter = new InstructionFormatter();
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofMillis(Constants.HTTP_TIMEOUT_MS))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    @Override
    public Route getRoute(List<Place> waypoints) throws IOException {
        validateWaypoints(waypoints);

        String coordinatesParam = encodeCoordinates(waypoints);
        String apiUrl = String.format(
                "%s/route/v1/driving/%s?overview=full&geometries=geojson&steps=true",
                osrmServerUrl, coordinatesParam);

        String body = executeGet(apiUrl);
        Route route = parseRouteResponse(body, waypoints);
        this.lastRoute = route;
        return route;
    }

    @Override
    public Route getOptimalRoute(List<Place> waypoints) throws IOException {
        validateWaypoints(waypoints);

        // With only 2 stops, fixed-order /route and /trip produce the same path.
        if (waypoints.size() == 2) {
            return getRoute(waypoints);
        }

        String coordinatesParam = encodeCoordinates(waypoints);
        // Keep the first waypoint as start and optimize the visiting order of all remaining stops.
        String apiUrl = String.format(
                "%s/trip/v1/driving/%s?source=first&destination=any&roundtrip=false&overview=full&geometries=geojson&steps=true",
                osrmServerUrl, coordinatesParam);

        String body = executeGet(apiUrl);
        Route route = parseTripResponse(body, waypoints);
        this.lastRoute = route;
        return route;
    }

    @Override
    public Route getLastRoute() {
        return lastRoute;
    }

    @Override
    public void setLastRoute(Route route) {
        this.lastRoute = route;
    }

    private void validateWaypoints(List<Place> waypoints) {
        if (waypoints == null || waypoints.size() < Constants.MIN_ROUTE_PLACES) {
            throw new IllegalArgumentException("Routing requires at least 2 waypoints.");
        }
        if (osrmServerUrl.isEmpty()) {
            throw new IllegalStateException("OSRM server URL is not configured.");
        }
    }

    private String encodeCoordinates(List<Place> waypoints) {
        return waypoints.stream()
                .map(p -> String.format(Locale.US, "%f,%f", p.getLongitude(), p.getLatitude()))
                .collect(Collectors.joining(";"));
    }

    private String executeGet(String apiUrl) throws IOException {
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(apiUrl))
                .timeout(Duration.ofMillis(Constants.HTTP_TIMEOUT_MS))
                .header("Accept", "application/json")
                .header("User-Agent", Constants.USER_AGENT)
                .GET()
                .build();

        try {
            HttpResponse<String> response = httpClient.send(request,
                    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() != 200) {
                log.error("OSRM API error: HTTP {} - {}", response.statusCode(), response.body());
                throw new IOException("OSRM API error: HTTP " + response.statusCode());
            }
            return response.body();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("OSRM request was interrupted.", e);
        }
    }

    /**
     * Parses OSRM /route/v1 response JSON.
     */
    Route parseRouteResponse(String jsonResponse, List<Place> waypoints) {
        return parseGeometryContainer(jsonResponse, "routes", waypoints, false);
    }

    /**
     * Parses OSRM /trip/v1 response JSON and reorders waypoints according to {@code waypoint_index}.
     */
    Route parseTripResponse(String jsonResponse, List<Place> waypoints) {
        return parseGeometryContainer(jsonResponse, "trips", waypoints, true);
    }

    private Route parseGeometryContainer(String jsonResponse, String arrayKey,
            List<Place> inputWaypoints, boolean reorderWaypoints) {
        JsonObject responseObject = JsonParser.parseString(jsonResponse).getAsJsonObject();

        String code = responseObject.has("code") && !responseObject.get("code").isJsonNull()
                ? responseObject.get("code").getAsString()
                : "";
        if (!"Ok".equalsIgnoreCase(code)) {
            String message = responseObject.has("message") && !responseObject.get("message").isJsonNull()
                    ? responseObject.get("message").getAsString()
                    : "Unknown error";
            log.error("OSRM API error ({}): {}", code, message);
            return null;
        }

        if (!responseObject.has(arrayKey) || !responseObject.get(arrayKey).isJsonArray()
                || responseObject.getAsJsonArray(arrayKey).isEmpty()) {
            log.error("OSRM response contains no '{}'", arrayKey);
            return null;
        }

        JsonObject routeObject = responseObject.getAsJsonArray(arrayKey).get(0).getAsJsonObject();

        double distanceMeters = routeObject.has("distance") && !routeObject.get("distance").isJsonNull()
                ? routeObject.get("distance").getAsDouble()
                : 0.0;
        double durationSeconds = routeObject.has("duration") && !routeObject.get("duration").isJsonNull()
                ? routeObject.get("duration").getAsDouble()
                : 0.0;

        List<Place> orderedWaypoints = reorderWaypoints
                ? reorderWaypointsFromTrip(responseObject, inputWaypoints)
                : new ArrayList<>(inputWaypoints);

        List<Coordinate> pathCoordinates = parseCoordinates(routeObject);
        String instructions = parseInstructions(routeObject);

        return new Route(orderedWaypoints, pathCoordinates, distanceMeters, durationSeconds, instructions);
    }

    /**
     * Reorders input waypoints using OSRM's {@code waypoints[i].waypoint_index}.
     * Falls back to input order if the array is missing or malformed.
     */
    private List<Place> reorderWaypointsFromTrip(JsonObject responseObject, List<Place> inputWaypoints) {
        if (!responseObject.has("waypoints") || !responseObject.get("waypoints").isJsonArray()) {
            return new ArrayList<>(inputWaypoints);
        }

        JsonArray wpArray = responseObject.getAsJsonArray("waypoints");
        if (wpArray.size() != inputWaypoints.size()) {
            log.warn("OSRM trip waypoints count ({}) does not match input count ({}); keeping input order",
                    wpArray.size(), inputWaypoints.size());
            return new ArrayList<>(inputWaypoints);
        }

        Place[] reordered = new Place[inputWaypoints.size()];
        for (int i = 0; i < wpArray.size(); i++) {
            JsonObject wpObj = wpArray.get(i).getAsJsonObject();
            if (!wpObj.has("waypoint_index") || wpObj.get("waypoint_index").isJsonNull()) {
                return new ArrayList<>(inputWaypoints);
            }
            int tripOrder = wpObj.get("waypoint_index").getAsInt();
            if (tripOrder < 0 || tripOrder >= reordered.length || reordered[tripOrder] != null) {
                log.warn("Invalid or duplicate waypoint_index {} in OSRM trip response; keeping input order", tripOrder);
                return new ArrayList<>(inputWaypoints);
            }
            reordered[tripOrder] = inputWaypoints.get(i);
        }

        return new ArrayList<>(Arrays.asList(reordered));
    }

    private List<Coordinate> parseCoordinates(JsonObject routeObject) {
        List<Coordinate> coordinates = new ArrayList<>();

        if (!routeObject.has("geometry") || !routeObject.get("geometry").isJsonObject()) {
            return coordinates;
        }

        JsonObject geometryObject = routeObject.getAsJsonObject("geometry");
        if (!geometryObject.has("coordinates") || !geometryObject.get("coordinates").isJsonArray()) {
            return coordinates;
        }

        JsonArray coordsArray = geometryObject.getAsJsonArray("coordinates");
        for (int i = 0; i < coordsArray.size(); i++) {
            JsonArray pointArray = coordsArray.get(i).getAsJsonArray();
            if (pointArray.size() >= 2) {
                double lng = pointArray.get(0).getAsDouble();
                double lat = pointArray.get(1).getAsDouble();
                coordinates.add(new Coordinate(lat, lng));
            }
        }

        return coordinates;
    }

    private String parseInstructions(JsonObject routeObject) {
        List<String> instructions = new ArrayList<>();

        if (!routeObject.has("legs") || !routeObject.get("legs").isJsonArray()) {
            return "";
        }

        JsonArray legsArray = routeObject.getAsJsonArray("legs");
        int stepGlobalIndex = 0;

        for (int legIndex = 0; legIndex < legsArray.size(); legIndex++) {
            JsonObject legObj = legsArray.get(legIndex).getAsJsonObject();

            if (!legObj.has("steps") || !legObj.get("steps").isJsonArray()) {
                continue;
            }

            JsonArray stepsArray = legObj.getAsJsonArray("steps");
            for (int stepIndex = 0; stepIndex < stepsArray.size(); stepIndex++) {
                JsonObject stepObj = stepsArray.get(stepIndex).getAsJsonObject();

                if (!stepObj.has("maneuver") || !stepObj.get("maneuver").isJsonObject()) {
                    continue;
                }

                JsonObject maneuverObj = stepObj.getAsJsonObject("maneuver");
                String stepName = stepObj.has("name") && !stepObj.get("name").isJsonNull()
                        ? stepObj.get("name").getAsString()
                        : "";
                String rotaryName = stepObj.has("rotary_name") && !stepObj.get("rotary_name").isJsonNull()
                        ? stepObj.get("rotary_name").getAsString()
                        : "";
                double stepDistance = stepObj.has("distance") && !stepObj.get("distance").isJsonNull()
                        ? stepObj.get("distance").getAsDouble()
                        : 0.0;

                String instruction = instructionFormatter.generateInstruction(maneuverObj, stepName, rotaryName);

                if (!instruction.isEmpty()) {
                    instructions.add(formatInstructionWithDistance(stepGlobalIndex + 1, instruction, stepDistance));
                    stepGlobalIndex++;
                }
            }
        }

        return String.join("\n", instructions);
    }

    private String formatInstructionWithDistance(int stepNumber, String instruction, double distanceInMeters) {
        String distanceStr = distanceInMeters >= 1000
                ? String.format(Locale.US, "%.1f km", distanceInMeters / 1000)
                : String.format(Locale.US, "%.0f m", distanceInMeters);
        return String.format("%d. %s (%s)", stepNumber, instruction, distanceStr);
    }
}
