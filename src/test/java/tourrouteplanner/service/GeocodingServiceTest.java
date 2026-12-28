package tourrouteplanner.service;

import org.junit.jupiter.api.Test;
import tourrouteplanner.model.Place;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class GeocodingServiceTest {

    private final GeocodingService service = new GeocodingService("http://localhost:8080");

    @Test
    void parseSearchResponseReadsAddressKeyAndSortsByImportance() {
        String json = """
                [
                  {
                    "osm_type": "node",
                    "osm_id": 100,
                    "lat": "21.0285",
                    "lon": "105.8542",
                    "display_name": "Low Place, Hanoi, Vietnam",
                    "importance": 0.2,
                    "address": {
                      "road": "Đinh Tiên Hoàng",
                      "city": "Hà Nội",
                      "country": "Việt Nam"
                    }
                  },
                  {
                    "osm_type": "way",
                    "osm_id": 200,
                    "lat": "16.0544",
                    "lon": "108.2022",
                    "name": "Cầu Rồng",
                    "display_name": "Cầu Rồng, Đà Nẵng, Việt Nam",
                    "importance": 0.9,
                    "address": {
                      "city": "Đà Nẵng",
                      "country": "Việt Nam"
                    }
                  }
                ]
                """;

        List<Place> places = service.parseSearchResponse(json);
        assertEquals(2, places.size());
        assertEquals("W200", places.get(0).getPlaceId());
        assertEquals("Cầu Rồng", places.get(0).getName());
        assertEquals("Đà Nẵng, Việt Nam", places.get(0).getAddress());

        assertEquals("N100", places.get(1).getPlaceId());
        assertEquals("Đinh Tiên Hoàng", places.get(1).getName());
        assertEquals("Đinh Tiên Hoàng, Hà Nội, Việt Nam", places.get(1).getAddress());
    }

    @Test
    void parseSearchResponseReturnsNullIdWhenMissingOrEmptySoDistinctPlacesDoNotCollide() {
        String json = """
                [
                  {
                    "osm_type": "",
                    "osm_id": 1,
                    "lat": "10.0",
                    "lon": "106.0",
                    "display_name": "Place A"
                  },
                  {
                    "lat": "11.0",
                    "lon": "107.0",
                    "display_name": "Place B"
                  }
                ]
                """;

        List<Place> places = service.parseSearchResponse(json);
        assertEquals(2, places.size());
        assertNull(places.get(0).getPlaceId());
        assertNull(places.get(1).getPlaceId());
        assertNotEquals(places.get(0), places.get(1));
    }

    @Test
    void parseReverseResponseHandlesSuccessAndError() {
        String okJson = """
                {
                  "place_id": 42,
                  "lat": "21.0285",
                  "lon": "105.8542",
                  "display_name": "Hồ Hoàn Kiếm, Hà Nội",
                  "address": {
                    "tourism": "Hồ Hoàn Kiếm",
                    "city": "Hà Nội",
                    "country": "Việt Nam"
                  }
                }
                """;
        Place place = service.parseReverseResponse(okJson, 21.0, 105.0);
        assertNotNull(place);
        assertEquals("nominatim_42", place.getPlaceId());
        assertEquals("Hồ Hoàn Kiếm", place.getName());
        assertEquals("Hà Nội, Việt Nam", place.getAddress());

        assertNull(service.parseReverseResponse("{\"error\":\"Unable to geocode\"}", 0, 0));
    }
}
