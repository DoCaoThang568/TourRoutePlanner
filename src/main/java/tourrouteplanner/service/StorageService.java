package tourrouteplanner.service;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonSyntaxException;
import com.google.gson.reflect.TypeToken;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tourrouteplanner.model.Place;
import tourrouteplanner.model.Route;
import tourrouteplanner.util.Constants;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.IOException;
import java.lang.reflect.Type;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/**
 * Service class responsible for persisting and loading application data
 * ({@link Place} lists and {@link Route} details) using UTF-8 JSON files.
 */
public class StorageService implements IStorageService {

    private static final Logger log = LoggerFactory.getLogger(StorageService.class);
    private final Gson gson;

    /**
     * Container encapsulating data loaded from a route JSON file.
     */
    public static class LoadedRouteData {
        private List<Place> places;
        private Route route;

        public LoadedRouteData(List<Place> places, Route route) {
            this.places = places;
            this.route = route;
        }

        public List<Place> getPlaces() {
            return places;
        }

        public Route getRoute() {
            return route;
        }
    }

    public StorageService() {
        this.gson = new GsonBuilder().setPrettyPrinting().create();
    }

    @Override
    public boolean saveRoute(File file, List<Place> places, Route route) {
        if (file == null || places == null) {
            log.warn("Cannot save route: file or places list is null");
            return false;
        }
        Path targetPath = file.toPath();
        ensureParentDirectory(targetPath);

        LoadedRouteData dataToSave = new LoadedRouteData(places, route);
        try (BufferedWriter writer = Files.newBufferedWriter(targetPath, StandardCharsets.UTF_8)) {
            gson.toJson(dataToSave, writer);
            log.info("Route saved to: {}", file.getAbsolutePath());
            return true;
        } catch (IOException e) {
            log.error("Error saving route to {}", file.getAbsolutePath(), e);
            return false;
        }
    }

    @Override
    public LoadedRouteData loadRoute(File file) {
        if (file == null || !file.exists() || !file.canRead()) {
            log.warn("Invalid or unreadable file: {}", file != null ? file.getAbsolutePath() : "null");
            return null;
        }
        try (BufferedReader reader = Files.newBufferedReader(file.toPath(), StandardCharsets.UTF_8)) {
            Type dataType = new TypeToken<LoadedRouteData>() {
            }.getType();
            LoadedRouteData loadedData = gson.fromJson(reader, dataType);
            if (loadedData != null) {
                log.info("Route loaded from: {}", file.getAbsolutePath());
            } else {
                log.warn("Could not parse route data from file: {}", file.getAbsolutePath());
            }
            return loadedData;
        } catch (IOException e) {
            log.error("IO error loading route from {}", file.getAbsolutePath(), e);
            return null;
        } catch (JsonSyntaxException e) {
            log.error("JSON syntax error in {}", file.getAbsolutePath(), e);
            return null;
        }
    }

    /**
     * Saves a list of places to a UTF-8 JSON file at the specified path.
     */
    public boolean savePlaces(List<Place> places, String filePath) {
        if (places == null || filePath == null || filePath.trim().isEmpty()) {
            log.warn("Places list and file path must not be null or empty");
            return false;
        }
        Path targetPath = Path.of(filePath);
        ensureParentDirectory(targetPath);

        try (BufferedWriter writer = Files.newBufferedWriter(targetPath, StandardCharsets.UTF_8)) {
            gson.toJson(places, writer);
            log.info("Place list saved to: {}", filePath);
            return true;
        } catch (IOException e) {
            log.error("Error saving place list to {}", filePath, e);
            return false;
        }
    }

    /**
     * Loads a list of places from a UTF-8 JSON file at the specified path.
     */
    public List<Place> loadPlaces(String filePath) {
        if (filePath == null || filePath.trim().isEmpty()) {
            log.warn("File path for loading places must not be empty");
            return new ArrayList<>();
        }
        Path targetPath = Path.of(filePath);
        if (!Files.exists(targetPath) || !Files.isReadable(targetPath)) {
            log.warn("Places file does not exist or is unreadable: {}", filePath);
            return new ArrayList<>();
        }

        try (BufferedReader reader = Files.newBufferedReader(targetPath, StandardCharsets.UTF_8)) {
            Type placeListType = new TypeToken<ArrayList<Place>>() {
            }.getType();
            List<Place> loadedPlaces = gson.fromJson(reader, placeListType);
            if (loadedPlaces != null) {
                log.info("Place list loaded from: {}", filePath);
                return loadedPlaces;
            }
            log.warn("Could not parse place data from: {}", filePath);
            return new ArrayList<>();
        } catch (IOException e) {
            log.error("IO error loading places from {}", filePath, e);
            return new ArrayList<>();
        } catch (JsonSyntaxException e) {
            log.error("JSON syntax error in places file {}", filePath, e);
            return new ArrayList<>();
        }
    }

    /**
     * Ensures that the application data directory exists.
     */
    public void ensureDataDirectoryExists() {
        File dataDir = new File(Constants.DATA_PATH);
        if (!dataDir.exists()) {
            if (dataDir.mkdirs()) {
                log.info("Data directory created: {}", Constants.DATA_PATH);
            } else {
                log.error("Could not create data directory: {}", Constants.DATA_PATH);
            }
        }
    }

    private void ensureParentDirectory(Path targetPath) {
        Path parent = targetPath.toAbsolutePath().getParent();
        if (parent != null && !Files.exists(parent)) {
            try {
                Files.createDirectories(parent);
            } catch (IOException e) {
                log.warn("Could not create parent directory {}: {}", parent, e.getMessage());
            }
        }
    }
}
