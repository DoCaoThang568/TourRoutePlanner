package tourrouteplanner.util;

import javafx.scene.control.Alert;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.text.Normalizer;
import java.util.Locale;
import java.util.Properties;
import java.util.regex.Pattern;

/**
 * Utility class containing commonly used helper functions.
 */
public class Utils {

    private static final Logger log = LoggerFactory.getLogger(Utils.class);
    private static final Pattern COMBINING_MARKS = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");

    private Utils() {
        // Prevent instantiation
    }

    /**
     * Displays an alert dialog.
     *
     * @param alertType The type of alert.
     * @param title     The title of the alert.
     * @param message   The content of the alert.
     */
    public static void showAlert(Alert.AlertType alertType, String title, String message) {
        Alert alert = new Alert(alertType);
        alert.setTitle(title);
        alert.setHeaderText(null);
        alert.setContentText(message);
        alert.showAndWait();
    }

    /**
     * Loads a configuration property from config.properties (classpath or target/classes).
     *
     * @param propertyName The name of the property to load.
     * @param defaultValue The default value to return if property is not found.
     * @return The trimmed property value, or the default value.
     */
    public static String loadConfigProperty(String propertyName, String defaultValue) {
        Properties prop = new Properties();
        String propFileName = Constants.CONFIG_FILE;

        // Attempt 1: Load from classpath (preferred)
        try (InputStream inputStream = Utils.class.getClassLoader().getResourceAsStream(propFileName)) {
            if (inputStream != null) {
                prop.load(new InputStreamReader(inputStream, StandardCharsets.UTF_8));
                String value = prop.getProperty(propertyName);
                if (value != null && !value.trim().isEmpty()) {
                    return value.trim();
                }
            }
        } catch (IOException e) {
            log.warn("Error loading config from classpath: {}", e.getMessage());
        }

        // Attempt 2: Load from target/classes fallback
        prop.clear();
        Path configPath = Paths.get("target", "classes", propFileName).toAbsolutePath();
        if (Files.exists(configPath)) {
            try (InputStream input = Files.newInputStream(configPath)) {
                prop.load(new InputStreamReader(input, StandardCharsets.UTF_8));
                String value = prop.getProperty(propertyName);
                if (value != null && !value.trim().isEmpty()) {
                    return value.trim();
                }
            } catch (IOException e) {
                log.warn("Error loading config from explicit path: {}", e.getMessage());
            }
        }

        return defaultValue;
    }

    /**
     * Loads a configuration property from config.properties.
     * Returns null if not found.
     */
    public static String loadConfigProperty(String propertyName) {
        return loadConfigProperty(propertyName, null);
    }

    /**
     * Checks whether a configured API key is present and not a placeholder value.
     */
    public static boolean isValidApiKey(String apiKey) {
        if (apiKey == null) {
            return false;
        }
        String trimmed = apiKey.trim();
        return !trimmed.isEmpty()
                && !"YOUR_API_KEY".equalsIgnoreCase(trimmed)
                && !"YOUR_MAPTILER_API_KEY".equalsIgnoreCase(trimmed);
    }

    /**
     * Strips trailing slashes from a base server URL.
     */
    public static String stripTrailingSlashes(String url) {
        if (url == null) {
            return "";
        }
        String trimmed = url.trim();
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        return trimmed;
    }

    /**
     * Formats duration in minutes to a concise human-readable string (e.g., "1h 25m" or "18 min").
     */
    public static String formatDuration(double durationMinutes) {
        long totalMinutes = Math.max(0, Math.round(durationMinutes));
        if (totalMinutes < 60) {
            return totalMinutes + " min";
        }
        long hours = totalMinutes / 60;
        long minutes = totalMinutes % 60;
        return minutes > 0 ? String.format("%dh %dm", hours, minutes) : hours + "h";
    }

    /**
     * Escapes special characters in a string for use in JavaScript string literals.
     */
    public static String escapeJavaScriptString(String value) {
        if (value == null) {
            return "";
        }
        return value.replace("\\", "\\\\")
                .replace("'", "\\'")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r")
                .replace("\t", "\\t")
                .replace("\b", "\\b")
                .replace("\f", "\\f")
                .replace("\u2028", "\\u2028")
                .replace("\u2029", "\\u2029");
    }

    /**
     * Removes diacritics (accents) from a string, including Vietnamese đ/Đ.
     * Example: "Đà Nẵng" becomes "Da Nang".
     */
    public static String removeAccents(String input) {
        if (input == null) {
            return null;
        }
        String replaced = input.replace('đ', 'd').replace('Đ', 'D');
        String nfdNormalizedString = Normalizer.normalize(replaced, Normalizer.Form.NFD);
        return COMBINING_MARKS.matcher(nfdNormalizedString).replaceAll("");
    }

    /**
     * Normalizes a string for search comparison (lowercase, no accents, alphanumeric only).
     * Example: "Đà Nẵng" -> "danang"
     */
    public static String normalizeForSearch(String input) {
        if (input == null) {
            return null;
        }
        String lowercased = input.toLowerCase(Locale.ROOT);
        String noAccents = removeAccents(lowercased);
        return noAccents.replaceAll("[^a-z0-9]", "");
    }

    /**
     * Extracts the most informative error message from a potentially wrapped Throwable.
     */
    public static String extractErrorMessage(Throwable ex) {
        if (ex == null) {
            return "Unknown error";
        }
        Throwable root = ex.getCause() != null ? ex.getCause() : ex;
        String msg = root.getMessage();
        return (msg != null && !msg.isBlank()) ? msg : root.getClass().getSimpleName();
    }
}
