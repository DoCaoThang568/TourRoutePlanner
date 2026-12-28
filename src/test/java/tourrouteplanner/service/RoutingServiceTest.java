package tourrouteplanner.service;

import org.junit.jupiter.api.Test;
import tourrouteplanner.model.Place;
import tourrouteplanner.model.Route;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class RoutingServiceTest {

    private final RoutingService service = new RoutingService("http://localhost:5000");

    @Test
    void parseRouteResponseExtractsDistanceDurationCoordinatesAndSteps() {
        Place a = new Place("A", 21.0, 105.8);
        Place b = new Place("B", 21.1, 105.9);
        String json = """
                {
                  "code": "Ok",
                  "routes": [
                    {
                      "distance": 12500.5,
                      "duration": 900.0,
                      "geometry": {
                        "coordinates": [[105.8, 21.0], [105.85, 21.05], [105.9, 21.1]]
                      },
                      "legs": [
                        {
                          "steps": [
                            {
                              "name": "Quốc lộ 1A",
                              "distance": 1250.0,
                              "maneuver": { "type": "depart", "modifier": "straight" }
                            },
                            {
                              "name": "B",
                              "distance": 0.0,
                              "maneuver": { "type": "arrive" }
                            }
                          ]
                        }
                      ]
                    }
                  ]
                }
                """;

        Route route = service.parseRouteResponse(json, List.of(a, b));
        assertNotNull(route);
        assertEquals(12.5005, route.getTotalDistanceKm(), 0.0001);
        assertEquals(15.0, route.getTotalDurationMinutes(), 0.0001);
        assertEquals(3, route.getCoordinates().size());
        assertEquals(21.0, route.getCoordinates().get(0).getLatitude(), 0.0001);
        assertEquals(105.8, route.getCoordinates().get(0).getLongitude(), 0.0001);
        assertTrue(route.getTurnByTurnInstructions().contains("1. Depart straight onto Quốc lộ 1A (1.3 km)"));
        assertTrue(route.getTurnByTurnInstructions().contains("2. Arrive at B (0 m)"));
    }

    @Test
    void parseTripResponseReordersWaypointsByWaypointIndex() {
        Place start = new Place("Start", 21.0, 105.8);
        Place far = new Place("Far", 21.5, 106.0);
        Place near = new Place("Near", 21.05, 105.82);

        String tripJson = """
                {
                  "code": "Ok",
                  "waypoints": [
                    { "waypoint_index": 0 },
                    { "waypoint_index": 2 },
                    { "waypoint_index": 1 }
                  ],
                  "trips": [
                    {
                      "distance": 50000,
                      "duration": 3600,
                      "geometry": {
                        "coordinates": [[105.8, 21.0], [105.82, 21.05], [106.0, 21.5]]
                      },
                      "legs": []
                    }
                  ]
                }
                """;

        Route route = service.parseTripResponse(tripJson, List.of(start, far, near));
        assertNotNull(route);
        assertEquals(List.of("Start", "Near", "Far"),
                route.getWaypoints().stream().map(Place::getName).toList());
    }

    @Test
    void parseTripResponseFallsBackToInputOrderOnInvalidIndex() {
        Place a = new Place("A", 1, 1);
        Place b = new Place("B", 2, 2);
        Place c = new Place("C", 3, 3);

        String badJson = """
                {
                  "code": "Ok",
                  "waypoints": [
                    { "waypoint_index": 0 },
                    { "waypoint_index": 0 },
                    { "waypoint_index": 1 }
                  ],
                  "trips": [
                    {
                      "distance": 1000,
                      "duration": 100,
                      "geometry": { "coordinates": [[1,1],[2,2]] },
                      "legs": []
                    }
                  ]
                }
                """;

        Route route = service.parseTripResponse(badJson, List.of(a, b, c));
        assertNotNull(route);
        assertEquals(List.of("A", "B", "C"),
                route.getWaypoints().stream().map(Place::getName).toList());
    }

    @Test
    void returnsNullWhenOsrmCodeNotOk() {
        Place a = new Place("A", 1, 1);
        Place b = new Place("B", 2, 2);
        assertNull(service.parseRouteResponse("{\"code\":\"NoRoute\",\"message\":\"No route\"}", List.of(a, b)));
    }
}
