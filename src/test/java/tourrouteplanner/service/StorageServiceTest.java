package tourrouteplanner.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tourrouteplanner.model.Place;
import tourrouteplanner.model.Route;

import java.io.File;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class StorageServiceTest {

    private final StorageService storage = new StorageService();

    @Test
    void saveAndLoadRoutePreservesVietnameseUtf8(@TempDir Path tempDir) {
        File target = tempDir.resolve("nested/tuyen-du-lich.json").toFile();
        List<Place> places = List.of(
                new Place("N1", "Hồ Hoàn Kiếm", 21.0285, 105.8542, "Đinh Tiên Hoàng, Hoàn Kiếm, Hà Nội", null, null, 0.9),
                new Place("W2", "Cầu Rồng Đà Nẵng", 16.0610, 108.2275, "Đường Nguyễn Văn Linh, Đà Nẵng", null, null, 0.85)
        );
        Route route = new Route(
                places,
                List.of(new Route.Coordinate(21.0285, 105.8542), new Route.Coordinate(16.0610, 108.2275)),
                765400.0,
                46800.0,
                "1. Depart onto Đường Lê Thái Tổ (1.2 km)"
        );

        assertTrue(storage.saveRoute(target, places, route));

        StorageService.LoadedRouteData loaded = storage.loadRoute(target);
        assertNotNull(loaded);
        assertEquals(2, loaded.getPlaces().size());
        assertEquals("Hồ Hoàn Kiếm", loaded.getPlaces().get(0).getName());
        assertEquals("Đinh Tiên Hoàng, Hoàn Kiếm, Hà Nội", loaded.getPlaces().get(0).getAddress());
        assertEquals("Cầu Rồng Đà Nẵng", loaded.getPlaces().get(1).getName());
        assertEquals(765.4, loaded.getRoute().getTotalDistanceKm(), 0.01);
        assertEquals("1. Depart onto Đường Lê Thái Tổ (1.2 km)", loaded.getRoute().getTurnByTurnInstructions());
    }

    @Test
    void saveAndLoadHandlesNullAndMissingFiles(@TempDir Path tempDir) {
        assertFalse(storage.saveRoute(null, List.of(), null));
        assertFalse(storage.saveRoute(tempDir.resolve("x.json").toFile(), null, null));
        assertNull(storage.loadRoute(null));
        assertNull(storage.loadRoute(tempDir.resolve("does-not-exist.json").toFile()));
    }

    @Test
    void saveAndLoadPlacesUtf8(@TempDir Path tempDir) {
        String path = tempDir.resolve("places.json").toString();
        List<Place> places = List.of(new Place("Đà Lạt", 11.9404, 108.4583));

        assertTrue(storage.savePlaces(places, path));
        List<Place> loaded = storage.loadPlaces(path);
        assertEquals(1, loaded.size());
        assertEquals("Đà Lạt", loaded.get(0).getName());
    }
}
