package tourrouteplanner.service;

import tourrouteplanner.model.Place;
import tourrouteplanner.model.Route;

import java.io.IOException;
import java.util.List;

/**
 * Interface for routing operations.
 * Implementations handle communication with routing APIs (e.g., OSRM).
 */
public interface IRoutingService {

    /**
     * Calculates a route passing through the waypoints in their exact given order.
     *
     * @param waypoints List of places to route through. Must contain at least 2 places.
     * @return A Route object containing path coordinates, distance, duration, and instructions.
     * @throws IOException              If there's an error communicating with the routing API.
     * @throws IllegalArgumentException If waypoints is null or contains fewer than 2 places.
     */
    Route getRoute(List<Place> waypoints) throws IOException;

    /**
     * Calculates an optimized route (TSP) starting from the first waypoint and visiting
     * all remaining waypoints in the shortest/fastest order.
     *
     * @param waypoints List of places to optimize. Must contain at least 2 places.
     * @return A Route object with {@link Route#getWaypoints()} ordered optimally.
     * @throws IOException              If there's an error communicating with the routing API.
     * @throws IllegalArgumentException If waypoints is null or contains fewer than 2 places.
     */
    Route getOptimalRoute(List<Place> waypoints) throws IOException;

    /**
     * Returns the last successfully calculated or loaded route.
     *
     * @return The last Route object, or null if no route is active.
     */
    Route getLastRoute();

    /**
     * Updates the cached last route (e.g., after loading a saved route or clearing).
     *
     * @param route The route to store, or null to clear.
     */
    void setLastRoute(Route route);
}
