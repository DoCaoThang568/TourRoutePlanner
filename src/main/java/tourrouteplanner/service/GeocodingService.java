package tourrouteplanner.service;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tourrouteplanner.model.Place;
import tourrouteplanner.util.Constants;
import tourrouteplanner.util.Utils;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Service for geocoding operations using the Nominatim API.
 * Handles forward geocoding (place search) and reverse geocoding (address lookup).
 */
public class GeocodingService implements IGeocodingService {

    private static final Logger log = LoggerFactory.getLogger(GeocodingService.class);

    private final HttpClient httpClient;
    private final String nominatimServerUrl;
    private volatile String lastNormalizedQuery = "";

    /**
     * Creates a GeocodingService configured from config.properties (or public Nominatim default).
     */
    public GeocodingService() {
        this(Utils.loadConfigProperty(Constants.CONFIG_NOMINATIM_URL, Constants.DEFAULT_NOMINATIM_URL));
    }

    /**
     * Creates a GeocodingService pointing at the specified base URL.
     */
    public GeocodingService(String nominatimServerUrl) {
        this.nominatimServerUrl = Utils.stripTrailingSlashes(nominatimServerUrl);
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofMillis(Constants.HTTP_TIMEOUT_MS))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    @Override
    public List<Place> searchPlaces(String query) throws IOException {
        if (query == null || query.trim().isEmpty()) {
            throw new IllegalArgumentException("Query string must not be empty.");
        }
        if (nominatimServerUrl.isEmpty()) {
            log.warn("Nominatim server URL is not configured. Returning empty list.");
            return new ArrayList<>();
        }

        String encodedQuery = URLEncoder.encode(query.trim(), StandardCharsets.UTF_8);
        String apiUrl = String.format(
                "%s/search?q=%s&format=json&addressdetails=1&limit=%d&polygon_geojson=1&countrycodes=vn&accept-language=vi",
                nominatimServerUrl, encodedQuery, Constants.MAX_SEARCH_RESULTS);

        lastNormalizedQuery = Utils.normalizeForSearch(query);

        HttpResponse<String> response = executeGet(apiUrl, "Nominatim place search");
        return parseSearchResponse(response.body());
    }

    @Override
    public Place reverseGeocode(double latitude, double longitude) throws IOException {
        if (nominatimServerUrl.isEmpty()) {
            throw new IllegalStateException("Nominatim server URL is not configured.");
        }

        String reversePath = (nominatimServerUrl.startsWith("http://localhost")
                || nominatimServerUrl.startsWith("http://127.0.0.1"))
                ? "/reverse.php"
                : "/reverse";
        String apiUrl = String.format(Locale.US,
                "%s%s?lat=%f&lon=%f&format=json&addressdetails=1&zoom=18&accept-language=vi",
                nominatimServerUrl, reversePath, latitude, longitude);

        try {
            HttpResponse<String> response = executeGet(apiUrl, "Nominatim reverse geocoding");
            return parseReverseResponse(response.body(), latitude, longitude);
        } catch (IOException e) {
            log.error("Nominatim reverse geocoding failed: {}", e.getMessage());
            throw e;
        }
    }

    @Override
    public String getLastNormalizedQuery() {
        return lastNormalizedQuery;
    }

    private HttpResponse<String> executeGet(String apiUrl, String apiName) throws IOException {
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(apiUrl))
                .timeout(Duration.ofMillis(Constants.HTTP_TIMEOUT_MS))
                .header("User-Agent", Constants.USER_AGENT)
                .header("Accept", "application/json")
                .GET()
                .build();

        try {
            HttpResponse<String> response = httpClient.send(request,
                    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() != 200) {
                log.error("{} API error: HTTP {} - {}", apiName, response.statusCode(), response.body());
                throw new IOException(apiName + " API returned HTTP " + response.statusCode());
            }
            return response;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException(apiName + " request was interrupted.", e);
        }
    }

    /**
     * Parses Nominatim search response JSON.
     */
    List<Place> parseSearchResponse(String jsonResponse) {
        List<Place> foundPlaces = new ArrayList<>();
        JsonArray resultsArray = JsonParser.parseString(jsonResponse).getAsJsonArray();

        for (int i = 0; i < resultsArray.size(); i++) {
            JsonObject placeObject = resultsArray.get(i).getAsJsonObject();
            Place place = parsePlaceFromJson(placeObject);
            if (place != null) {
                foundPlaces.add(place);
            }
        }

        // Sort by importance descending
        foundPlaces.sort((p1, p2) -> Double.compare(p2.getImportance(), p1.getImportance()));
        return foundPlaces;
    }

    private Place parsePlaceFromJson(JsonObject placeObject) {
        if (!placeObject.has("lat") || !placeObject.has("lon")) {
            return null;
        }

        String displayName = placeObject.has("display_name") && !placeObject.get("display_name").isJsonNull()
                ? placeObject.get("display_name").getAsString()
                : "No display name";
        double lat = placeObject.get("lat").getAsDouble();
        double lon = placeObject.get("lon").getAsDouble();

        double[] boundingBox = parseBoundingBox(placeObject);
        String geoJsonString = parseGeoJson(placeObject);
        double importance = parseImportance(placeObject);
        String placeId = parsePlaceId(placeObject);

        String[] nameAndAddress = parseNameAndAddress(placeObject, displayName);
        return new Place(placeId, nameAndAddress[0], lat, lon, nameAndAddress[1], boundingBox, geoJsonString, importance);
    }

    /**
     * Parses reverse geocoding response JSON.
     */
    Place parseReverseResponse(String jsonResponse, double originalLat, double originalLng) {
        JsonObject resultObject = JsonParser.parseString(jsonResponse).getAsJsonObject();

        if (resultObject.has("error")) {
            log.warn("Nominatim reverse geocoding returned error: {}", resultObject.get("error").getAsString());
            return null;
        }

        double lat = resultObject.has("lat") ? resultObject.get("lat").getAsDouble() : originalLat;
        double lon = resultObject.has("lon") ? resultObject.get("lon").getAsDouble() : originalLng;
        String displayName = resultObject.has("display_name") && !resultObject.get("display_name").isJsonNull()
                ? resultObject.get("display_name").getAsString()
                : String.format(Locale.US, "%.5f, %.5f", lat, lon);

        double[] boundingBox = parseBoundingBox(resultObject);
        String geoJsonString = parseGeoJson(resultObject);
        String placeId = parsePlaceId(resultObject);

        String name = displayName;
        String address = displayName;

        if (resultObject.has("address") && resultObject.get("address").isJsonObject()) {
            JsonObject addressObject = resultObject.getAsJsonObject("address");
            name = extractNameFromAddress(addressObject, displayName);
            address = buildDetailedAddress(addressObject);
            if (address.isEmpty()) {
                address = displayName;
            }
        }

        return new Place(placeId, name, lat, lon, address, boundingBox, geoJsonString);
    }

    private double[] parseBoundingBox(JsonObject obj) {
        if (obj.has("boundingbox") && obj.get("boundingbox").isJsonArray()) {
            JsonArray bboxArray = obj.getAsJsonArray("boundingbox");
            if (bboxArray.size() == 4) {
                return new double[] {
                        bboxArray.get(0).getAsDouble(),
                        bboxArray.get(1).getAsDouble(),
                        bboxArray.get(2).getAsDouble(),
                        bboxArray.get(3).getAsDouble()
                };
            }
        }
        return null;
    }

    private String parseGeoJson(JsonObject obj) {
        if (obj.has("geojson") && obj.get("geojson").isJsonObject()) {
            return obj.getAsJsonObject("geojson").toString();
        }
        return null;
    }

    private double parseImportance(JsonObject obj) {
        if (obj.has("importance") && obj.get("importance").isJsonPrimitive()
                && obj.get("importance").getAsJsonPrimitive().isNumber()) {
            return obj.get("importance").getAsDouble();
        }
        return 0.0;
    }

    private String parsePlaceId(JsonObject obj) {
        if (obj.has("osm_type") && obj.has("osm_id")
                && !obj.get("osm_type").isJsonNull() && !obj.get("osm_id").isJsonNull()) {
            String osmType = obj.get("osm_type").getAsString();
            if (!osmType.isEmpty()) {
                return osmType.substring(0, 1).toUpperCase(Locale.ROOT) + obj.get("osm_id").getAsString();
            }
        }
        if (obj.has("place_id") && !obj.get("place_id").isJsonNull()) {
            return "nominatim_" + obj.get("place_id").getAsString();
        }
        // Return null so Place.equals falls back to coordinates/name/address instead of colliding on "unknown_id"
        return null;
    }

    private String[] parseNameAndAddress(JsonObject placeObject, String displayName) {
        String name;
        String address = "";

        int firstCommaIndex = displayName.indexOf(',');
        if (firstCommaIndex > 0) {
            name = displayName.substring(0, firstCommaIndex).trim();
            if (firstCommaIndex + 1 < displayName.length()) {
                address = displayName.substring(firstCommaIndex + 1).trim();
            }
        } else {
            name = displayName;
        }

        // Nominatim format=json&addressdetails=1 returns the object under key "address"
        JsonObject addressObj = null;
        if (placeObject.has("address") && placeObject.get("address").isJsonObject()) {
            addressObj = placeObject.getAsJsonObject("address");
        } else if (placeObject.has("addressdetails") && placeObject.get("addressdetails").isJsonObject()) {
            addressObj = placeObject.getAsJsonObject("addressdetails");
        }

        if (addressObj != null) {
            if (placeObject.has("name") && !placeObject.get("name").isJsonNull()
                    && !placeObject.get("name").getAsString().isBlank()) {
                name = placeObject.get("name").getAsString().trim();
            } else {
                String extractedName = extractNameFromAddressDetails(addressObj);
                if (extractedName != null && !extractedName.isEmpty()) {
                    name = extractedName;
                }
            }
            String constructedAddress = buildDetailedAddress(addressObj);
            if (!constructedAddress.isEmpty()) {
                address = constructedAddress;
            }
        }

        if (name != null && address != null && name.equalsIgnoreCase(address)) {
            address = "";
        }
        if (name == null || name.trim().isEmpty()) {
            name = displayName;
        }
        if (address == null) {
            address = "";
        }

        return new String[] { name, address };
    }

    private String extractNameFromAddressDetails(JsonObject addressObj) {
        if (addressObj.has("name"))
            return addressObj.get("name").getAsString();
        if (addressObj.has("road") && addressObj.has("house_number")) {
            return addressObj.get("house_number").getAsString() + " " + addressObj.get("road").getAsString();
        }
        if (addressObj.has("amenity"))
            return addressObj.get("amenity").getAsString();
        if (addressObj.has("tourism"))
            return addressObj.get("tourism").getAsString();
        if (addressObj.has("shop"))
            return addressObj.get("shop").getAsString();
        if (addressObj.has("road"))
            return addressObj.get("road").getAsString();
        return null;
    }

    private String extractNameFromAddress(JsonObject addressObject, String displayName) {
        if (addressObject.has("road")) {
            String name = addressObject.get("road").getAsString();
            if (addressObject.has("house_number")) {
                name = addressObject.get("house_number").getAsString() + " " + name;
            }
            return name;
        }
        if (addressObject.has("amenity"))
            return addressObject.get("amenity").getAsString();
        if (addressObject.has("shop"))
            return addressObject.get("shop").getAsString();
        if (addressObject.has("tourism"))
            return addressObject.get("tourism").getAsString();
        if (addressObject.has("city"))
            return addressObject.get("city").getAsString();
        if (addressObject.has("county"))
            return addressObject.get("county").getAsString();
        if (addressObject.has("state"))
            return addressObject.get("state").getAsString();
        if (addressObject.has("country"))
            return addressObject.get("country").getAsString();

        if (displayName.contains(",")) {
            return displayName.substring(0, displayName.indexOf(",")).trim();
        }
        return displayName;
    }

    private String buildDetailedAddress(JsonObject addressObj) {
        StringBuilder sb = new StringBuilder();
        appendAddressComponent(sb, addressObj, "house_number");
        appendAddressComponent(sb, addressObj, "road");
        appendAddressComponent(sb, addressObj, "suburb");
        appendAddressComponent(sb, addressObj, "village");
        appendAddressComponent(sb, addressObj, "town");
        appendAddressComponent(sb, addressObj, "city_district");
        appendAddressComponent(sb, addressObj, "city");
        appendAddressComponent(sb, addressObj, "county");
        appendAddressComponent(sb, addressObj, "state_district");
        appendAddressComponent(sb, addressObj, "state");
        appendAddressComponent(sb, addressObj, "postcode");
        appendAddressComponent(sb, addressObj, "country");
        return sb.toString().trim();
    }

    private void appendAddressComponent(StringBuilder builder, JsonObject addressObject, String key) {
        if (addressObject.has(key) && !addressObject.get(key).isJsonNull()) {
            String val = addressObject.get(key).getAsString().trim();
            if (!val.isEmpty()) {
                if (builder.length() > 0) {
                    builder.append(", ");
                }
                builder.append(val);
            }
        }
    }

    /**
     * Normalizes an input string for comparison (delegates to {@link Utils#normalizeForSearch(String)}).
     */
    public static String normalizeString(String input) {
        String normalized = Utils.normalizeForSearch(input);
        return normalized != null ? normalized : "";
    }
}
