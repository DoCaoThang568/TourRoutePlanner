# Tour Route Planner

![Status](https://img.shields.io/badge/Status-Active-brightgreen)
![Java](https://img.shields.io/badge/Java-17+-orange)
![JavaFX](https://img.shields.io/badge/JavaFX-21-blue)
![Maven](https://img.shields.io/badge/Maven-3.6+-red)

A JavaFX desktop application for planning and visualizing tourist routes in Vietnam, featuring interactive Leaflet maps, turn-by-turn navigation, and TSP route optimization.

## Features

### Interactive Mapping
- **JavaFX WebView + Leaflet 1.9.4**: Free, cross-platform, license-free embedded map rendering (no JxBrowser required).
- **OpenStreetMap & MapTiler**: Works out of the box with OpenStreetMap tiles, with optional MapTiler Outdoor tile support.
- **Place Search & Geocoding**: Forward geocoding with debounced auto-suggestions via Nominatim API (with Vietnamese diacritic normalization).
- **Reverse Geocoding**: Click anywhere on the map to look up and add the location asynchronously.
- **GeoJSON & Bounding Box Highlighting**: Highlights selected places directly on the map.

### Routing & Optimization
- **OSRM Powered**: Uses `/trip/v1/driving` to optimize stop visiting order (keeping stop #1 fixed) when clicking **Find Optimal Route**, and `/route/v1/driving` for fixed-order recalculation after manual reordering.
- **Multi-Segment Coloring**: Numbered markers (`1, 2, 3...`) matching route table order, with distinct colors for each leg.
- **Turn-by-Turn Directions**: Collapsible directions panel showing total distance, estimated travel time, and step-by-step instructions.
- **Save & Load**: UTF-8 JSON persistence for routes and places.

### UI/UX & Shortcuts
- **Light & Dark Mode**: Toggle theme directly from the header.
- **Responsive Layout**: Split pane with dynamic text wrapping and automatic Leaflet map resizing.
- **Async Requests**: Non-blocking HTTP calls using Java 17 `HttpClient` + `CompletableFuture` with loading indicators.

| Shortcut | Action |
| --- | --- |
| `Ctrl` + `S` | Save Route |
| `Ctrl` + `O` | Load Route |
| `Ctrl` + `F` | Focus Search Box |
| `Delete` | Remove Selected Place (when not typing in a text field) |
| `Escape` | Clear Highlight (and Search Box when focused) |

## Architecture

```
src/main/java/tourrouteplanner
├── Main.java                 # JavaFX entry point & lifecycle
├── controller/
│   ├── MainController.java   # UI coordinator & keyboard shortcuts
│   ├── MapHelper.java        # JavaFX WebView + Leaflet JS bridge
│   ├── SearchHelper.java     # Place search & debounced suggestions
│   └── RouteHelper.java      # Route table management & routing
├── model/
│   ├── Place.java
│   └── Route.java
├── service/
│   ├── IGeocodingService.java / GeocodingService.java  # Nominatim (HttpClient)
│   ├── IRoutingService.java   / RoutingService.java    # OSRM /route & /trip (HttpClient)
│   └── IStorageService.java   / StorageService.java    # Pure UTF-8 JSON persistence
└── util/
    ├── Constants.java
    ├── InstructionFormatter.java
    ├── Messages.java
    └── Utils.java
```

Logs are written to console and `logs/tourrouteplanner.log` via SLF4J + Logback.

## Getting Started

### Prerequisites
- **Java 17+**
- **Maven 3.6+**

No commercial license or API key is required to run the app!

### Optional Configuration
Copy `src/main/resources/config.properties.example` to `src/main/resources/config.properties` to override defaults:

```properties
# Optional: MapTiler API key (falls back to OpenStreetMap if omitted)
# maptiler.api.key=YOUR_MAPTILER_API_KEY

# Optional: Local self-hosted servers
# osrm.server.url=http://localhost:5000
# nominatim.server.url=http://localhost:8080
```

### Build, Test & Run

```bash
mvn test
mvn clean javafx:run
```

### Docker (Optional)
Run a local Nominatim server for Vietnam:

```bash
docker-compose up -d
```

Then set `nominatim.server.url=http://localhost:8080` in `config.properties`.

## Technologies
- **JavaFX 21** (`javafx-controls`, `javafx-fxml`, `javafx-web`)
- **Leaflet 1.9.4** (OpenStreetMap / MapTiler tiles)
- **OSRM** (`/route/v1` & `/trip/v1`) & **Nominatim**
- **Gson**, **SLF4J / Logback**, **JUnit 5**

## Author
- **Cao Thang**
