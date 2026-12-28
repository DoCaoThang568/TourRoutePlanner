package tourrouteplanner.service;

import tourrouteplanner.model.Place;
import tourrouteplanner.model.Route;

import java.io.File;
import java.util.List;

/**
 * Interface for storage operations.
 * Pure persistence contract with no UI toolkit dependencies.
 */
public interface IStorageService {

    /**
     * Saves a route (places and route info) to the specified file.
     *
     * @param file   The file to save to.
     * @param places List of places in the route.
     * @param route  The calculated route information (can be null).
     * @return true if save was successful, false otherwise.
     */
    boolean saveRoute(File file, List<Place> places, Route route);

    /**
     * Loads a route from the specified file.
     *
     * @param file The file to load from.
     * @return The loaded route data, or null if loading failed.
     */
    StorageService.LoadedRouteData loadRoute(File file);
}
