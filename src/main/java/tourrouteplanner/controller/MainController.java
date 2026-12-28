package tourrouteplanner.controller;

import javafx.application.Platform;
import javafx.collections.ListChangeListener;
import javafx.fxml.FXML;
import javafx.scene.control.Alert;
import javafx.scene.control.Button;
import javafx.scene.control.ButtonType;
import javafx.scene.control.Label;
import javafx.scene.control.ListView;
import javafx.scene.control.ProgressIndicator;
import javafx.scene.control.ScrollPane;
import javafx.scene.control.TableColumn;
import javafx.scene.control.TableView;
import javafx.scene.control.TextArea;
import javafx.scene.control.TextField;
import javafx.scene.control.TextInputControl;
import javafx.scene.control.TitledPane;
import javafx.scene.control.Tooltip;
import javafx.scene.image.Image;
import javafx.scene.image.ImageView;
import javafx.scene.layout.BorderPane;
import javafx.scene.layout.HBox;
import javafx.scene.layout.StackPane;
import javafx.stage.FileChooser;
import javafx.stage.Window;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tourrouteplanner.model.Place;
import tourrouteplanner.model.Route;
import tourrouteplanner.service.GeocodingService;
import tourrouteplanner.service.IGeocodingService;
import tourrouteplanner.service.IRoutingService;
import tourrouteplanner.service.IStorageService;
import tourrouteplanner.service.RoutingService;
import tourrouteplanner.service.StorageService;
import tourrouteplanner.util.Constants;
import tourrouteplanner.util.Messages;
import tourrouteplanner.util.Utils;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Locale;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;

/**
 * Main controller for the Tour Route Planner application.
 * Acts as coordinator delegating to helper classes:
 * - MapHelper: Embedded JavaFX WebView map (Leaflet)
 * - SearchHelper: Place search and debounced suggestions
 * - RouteHelper: Route table management and OSRM routing/optimization
 */
public class MainController {

    private static final Logger log = LoggerFactory.getLogger(MainController.class);

    // ==================== FXML UI Components ====================

    @FXML
    private TextField searchBox;
    @FXML
    private ListView<Place> placeListView;
    @FXML
    private ListView<String> suggestionsListView;
    @FXML
    private TableView<Place> routeTableView;
    @FXML
    private TableColumn<Place, Integer> routeIndexColumn;
    @FXML
    private TableColumn<Place, String> routePlaceNameColumn;
    @FXML
    private TableColumn<Place, String> routePlaceAddressColumn;
    @FXML
    private Button removeSelectedButton;
    @FXML
    private Button findRouteButton;
    @FXML
    private Button moveUpButton;
    @FXML
    private Button moveDownButton;
    @FXML
    private Button clearAllButton;
    @FXML
    private Button darkModeToggle;
    @FXML
    private Label searchPlaceholder;
    @FXML
    private ProgressIndicator loadingSpinner;
    @FXML
    private Label loadingLabel;
    @FXML
    private HBox loadingContainer;
    @FXML
    private StackPane mapPane;
    @FXML
    private BorderPane mapAndControlsPane;
    @FXML
    private ScrollPane dynamicRouteInfoScrollPane;
    @FXML
    private TextArea dynamicRouteInfoTextArea;
    @FXML
    private TitledPane directionsPane;
    @FXML
    private Label statusLabel;

    // ==================== Services ====================

    private IRoutingService routingService;
    private IGeocodingService geocodingService;
    private IStorageService storageService;

    // ==================== Helper Classes ====================

    private MapHelper mapHelper;
    private SearchHelper searchHelper;
    private RouteHelper routeHelper;

    // ==================== State ====================

    private boolean isDarkMode = false;

    // ==================== Initialization ====================

    @FXML
    public void initialize() {
        routingService = new RoutingService();
        geocodingService = new GeocodingService();
        storageService = new StorageService();

        // RouteHelper must be initialized first for SearchHelper callbacks
        initializeRouteHelper();
        initializeMapHelper();
        initializeSearchHelper();

        setDarkModeButtonIcon(false);
        darkModeToggle.setTooltip(new Tooltip(Messages.TOOLTIP_DARK_MODE));

        setupRouteInfoArea();
        setupPlaceholderListeners();
        setupKeyboardShortcuts();

        updateSearchPlaceholderVisibility();
        updateButtonStates();
    }

    private void initializeMapHelper() {
        mapHelper = new MapHelper(mapPane, this::handleMapClick, this::logFromJs);
        mapHelper.initialize();
    }

    private void initializeSearchHelper() {
        searchHelper = new SearchHelper(geocodingService, searchBox, placeListView,
                suggestionsListView, statusLabel, this::setLoading);

        searchHelper.setOnPlaceAdd(place -> {
            if (routeHelper.addPlace(place)) {
                mapHelper.refreshMarkers(routeHelper.getCurrentRoutePlaces());
                placeListView.refresh();
                if (routeHelper.isRouteCalculated() && routeHelper.getCurrentRoutePlaces().size() >= Constants.MIN_ROUTE_PLACES) {
                    routeHelper.findRoute();
                }
            }
        });

        searchHelper.setOnPlaceSelect(place -> {
            mapHelper.showPlace(place);
            statusLabel.setText("Selected: " + place.getName());
        });

        searchHelper.setupPlaceListView(routeHelper.getCurrentRoutePlaces());
        searchHelper.setupSuggestionsListView();
        searchHelper.setupSearchBoxListener();
    }

    private void setLoading(boolean loading, String message) {
        Platform.runLater(() -> {
            if (loadingLabel != null && message != null) {
                loadingLabel.setText(message);
            }
            if (loadingContainer != null) {
                loadingContainer.setVisible(loading);
                loadingContainer.setManaged(loading);
            }
        });
    }

    private void initializeRouteHelper() {
        routeHelper = new RouteHelper(routingService, routeTableView,
                routeIndexColumn, routePlaceNameColumn, routePlaceAddressColumn,
                statusLabel, this::setLoading);

        routeHelper.setOnRouteUpdate(route -> {
            if (route != null && route.getCoordinates() != null && !route.getCoordinates().isEmpty()) {
                mapHelper.drawRoute(route.getCoordinates(), route.getWaypoints());
                mapHelper.fitToRoute();
                String summary = formatRouteSummary(route);
                updateDynamicRouteInfo(summary, route.getTurnByTurnInstructions(), true);
            } else {
                mapHelper.clearRoute();
                updateDynamicRouteInfo(null, null, false);
            }
        });

        routeHelper.setOnMapRefresh(places -> mapHelper.refreshMarkers(places));

        routeHelper.setOnClearConfirmed(() -> {
            mapHelper.clearAllMarkers();
            mapHelper.clearRoute();
            mapHelper.clearHighlight();
            updateDynamicRouteInfo(null, null, false);
        });

        routeHelper.setOnPlaceSelect(place -> {
            mapHelper.showPlace(place);
            statusLabel.setText("Moved to: " + place.getName());
        });

        routeTableView.getSelectionModel().selectedItemProperty().addListener(
                (obs, oldSelection, newSelection) -> updateButtonStates());

        routeHelper.setupRouteTableView();
    }

    private void setupRouteInfoArea() {
        if (dynamicRouteInfoTextArea != null) {
            dynamicRouteInfoTextArea.setEditable(false);
            dynamicRouteInfoTextArea.setWrapText(true);
        }
        if (dynamicRouteInfoScrollPane != null) {
            // Keep scroll pane visible inside directionsPane; visibility is controlled on directionsPane itself
            dynamicRouteInfoScrollPane.setVisible(true);
            dynamicRouteInfoScrollPane.setManaged(true);
            dynamicRouteInfoScrollPane.setPrefHeight(160);
            dynamicRouteInfoScrollPane.setMinHeight(100);
        }
        if (directionsPane != null) {
            directionsPane.setExpanded(false);
            directionsPane.setVisible(false);
            directionsPane.setManaged(false);
        }
    }

    private void setupPlaceholderListeners() {
        searchHelper.getSearchResults().addListener(
                (ListChangeListener.Change<? extends Place> c) -> {
                    updateSearchPlaceholderVisibility();
                    if (searchHelper.getSearchResults().isEmpty()) {
                        placeListView.getSelectionModel().clearSelection();
                    }
                });

        routeHelper.getCurrentRoutePlaces().addListener(
                (ListChangeListener.Change<? extends Place> c) -> {
                    updateButtonStates();
                    placeListView.refresh();
                });
    }

    private void setupKeyboardShortcuts() {
        Platform.runLater(() -> {
            if (mapPane.getScene() != null) {
                mapPane.getScene().setOnKeyPressed(event -> {
                    if (event.isControlDown()) {
                        switch (event.getCode()) {
                            case S -> handleSaveRoute();
                            case O -> handleLoadRoute();
                            case F -> searchBox.requestFocus();
                            default -> {
                            }
                        }
                    } else {
                        boolean editingText = mapPane.getScene().getFocusOwner() instanceof TextInputControl;
                        switch (event.getCode()) {
                            case DELETE -> {
                                // Do not remove a route place while user is editing text in searchBox
                                if (!editingText && routeTableView.getSelectionModel().getSelectedItem() != null) {
                                    handleRemoveSelected();
                                }
                            }
                            case ESCAPE -> {
                                mapHelper.clearHighlight();
                                if (searchBox.isFocused()) {
                                    searchBox.clear();
                                }
                            }
                            default -> {
                            }
                        }
                    }
                });
                log.debug("Keyboard shortcuts initialized");
            }
        });
    }

    // ==================== FXML Event Handlers ====================

    @FXML
    private void handleSearch() {
        searchHelper.handleSearch(searchBox.getText());
    }

    @FXML
    private void handleFindRoute() {
        routeHelper.findOptimalRoute();
    }

    @FXML
    private void handleRemoveSelected() {
        routeHelper.removeSelected();
    }

    @FXML
    private void handleClearAllPlaces() {
        routeHelper.clearAll();
    }

    @FXML
    private void handleMoveUp() {
        routeHelper.moveUp();
    }

    @FXML
    private void handleMoveDown() {
        routeHelper.moveDown();
    }

    @FXML
    private void handleSaveRoute() {
        if (routeHelper.getCurrentRoutePlaces().isEmpty()) {
            Utils.showAlert(Alert.AlertType.INFORMATION, Messages.ALERT_INFO_TITLE, Messages.ERROR_NO_ROUTE_TO_SAVE);
            return;
        }
        File file = showFileDialog(true);
        if (file != null) {
            boolean saved = storageService.saveRoute(
                    file,
                    new ArrayList<>(routeHelper.getCurrentRoutePlaces()),
                    routeHelper.getLastRoute());
            if (saved) {
                statusLabel.setText(Messages.SUCCESS_ROUTE_SAVED);
            } else {
                Utils.showAlert(Alert.AlertType.ERROR, Messages.ALERT_ERROR_TITLE, Messages.ERROR_SAVE_FAILED);
            }
        }
    }

    @FXML
    private void handleLoadRoute() {
        File file = showFileDialog(false);
        if (file == null) {
            return;
        }

        mapHelper.clearHighlight();
        StorageService.LoadedRouteData loadedData = storageService.loadRoute(file);

        if (loadedData != null && loadedData.getPlaces() != null) {
            routeHelper.setPlaces(loadedData.getPlaces());
            mapHelper.refreshMarkers(loadedData.getPlaces());

            Route loadedRoute = loadedData.getRoute();
            if (loadedRoute != null && loadedRoute.getCoordinates() != null
                    && !loadedRoute.getCoordinates().isEmpty()) {
                routeHelper.setLastRoute(loadedRoute);
                routeHelper.setRouteCalculated(true);
                mapHelper.drawRoute(loadedRoute.getCoordinates(), loadedData.getPlaces());
                mapHelper.fitToRoute();
                updateDynamicRouteInfo(
                        formatRouteSummary(loadedRoute),
                        loadedRoute.getTurnByTurnInstructions(),
                        true);
            } else if (routeHelper.getCurrentRoutePlaces().size() >= Constants.MIN_ROUTE_PLACES) {
                routeHelper.setLastRoute(null);
                routeHelper.findRoute();
            } else {
                routeHelper.setLastRoute(null);
                routeHelper.setRouteCalculated(false);
                mapHelper.clearRoute();
                updateDynamicRouteInfo(null, null, false);
            }
            statusLabel.setText(Messages.SUCCESS_ROUTE_LOADED);
        } else {
            Utils.showAlert(Alert.AlertType.ERROR, Messages.ALERT_ERROR_TITLE, Messages.ERROR_LOAD_FAILED);
        }
    }

    @FXML
    private void onExit() {
        shutdown();
        Platform.exit();
    }

    @FXML
    private void handleAbout() {
        Alert about = new Alert(Alert.AlertType.INFORMATION);
        about.setTitle(Messages.ALERT_ABOUT_TITLE);
        about.setHeaderText(Constants.APP_NAME + " v" + Constants.APP_VERSION);
        about.setContentText(Messages.ABOUT_CONTENT);
        about.showAndWait();
    }

    @FXML
    private void toggleDarkMode() {
        isDarkMode = !isDarkMode;

        if (placeListView.getScene() != null && placeListView.getScene().getRoot() != null) {
            var rootClasses = placeListView.getScene().getRoot().getStyleClass();
            if (isDarkMode) {
                if (!rootClasses.contains(Constants.DARK_MODE_CLASS)) {
                    rootClasses.add(Constants.DARK_MODE_CLASS);
                }
                statusLabel.setText(Messages.STATUS_DARK_MODE);
                setDarkModeButtonIcon(true);
                darkModeToggle.setTooltip(new Tooltip(Messages.TOOLTIP_LIGHT_MODE));
            } else {
                rootClasses.remove(Constants.DARK_MODE_CLASS);
                statusLabel.setText(Messages.STATUS_LIGHT_MODE);
                setDarkModeButtonIcon(false);
                darkModeToggle.setTooltip(new Tooltip(Messages.TOOLTIP_DARK_MODE));
            }
        }
    }

    // ==================== JavaScript Callbacks (from map.html) ====================

    public void handleMapClick(double lat, double lng) {
        setLoading(true, Messages.STATUS_REVERSE_GEOCODING);
        Platform.runLater(() -> statusLabel.setText(Messages.STATUS_REVERSE_GEOCODING));

        CompletableFuture.supplyAsync(() -> {
            try {
                return geocodingService.reverseGeocode(lat, lng);
            } catch (IOException e) {
                throw new CompletionException(e);
            }
        }).thenAcceptAsync(clickedPlace -> {
            setLoading(false, Messages.STATUS_READY);
            if (clickedPlace != null) {
                Alert confirmDialog = new Alert(Alert.AlertType.CONFIRMATION);
                confirmDialog.setTitle("Add Place");
                confirmDialog.setHeaderText("Add place from map?");
                confirmDialog.setContentText("Do you want to add \"" + clickedPlace.getName() + "\" to the route?");

                Optional<ButtonType> result = confirmDialog.showAndWait();
                if (result.isPresent() && result.get() == ButtonType.OK) {
                    if (routeHelper.addPlace(clickedPlace)) {
                        mapHelper.refreshMarkers(routeHelper.getCurrentRoutePlaces());
                        if (routeHelper.isRouteCalculated()
                                && routeHelper.getCurrentRoutePlaces().size() >= Constants.MIN_ROUTE_PLACES) {
                            routeHelper.findRoute();
                        }
                    }
                } else {
                    statusLabel.setText(Messages.STATUS_READY);
                }
            } else {
                statusLabel.setText(Messages.STATUS_READY);
                Utils.showAlert(Alert.AlertType.INFORMATION, Messages.ALERT_INFO_TITLE,
                        Messages.ERROR_REVERSE_GEOCODE_FAILED);
            }
        }, Platform::runLater).exceptionally(ex -> {
            Platform.runLater(() -> {
                setLoading(false, Messages.STATUS_READY);
                statusLabel.setText(Messages.STATUS_READY);
                String errMsg = Utils.extractErrorMessage(ex);
                log.error("Error in reverse geocoding: {}", errMsg, ex);
                Utils.showAlert(Alert.AlertType.ERROR, Messages.ALERT_ERROR_TITLE,
                        Messages.ERROR_REVERSE_GEOCODE_ERROR + errMsg);
            });
            return null;
        });
    }

    public void logFromJs(String message) {
        log.debug("[JS] {}", message);
    }

    // ==================== UI Helper Methods ====================

    private File showFileDialog(boolean saveDialog) {
        Window ownerWindow = mapPane.getScene().getWindow();
        FileChooser fileChooser = new FileChooser();
        fileChooser.setTitle(saveDialog ? Messages.DIALOG_SAVE_TITLE : Messages.DIALOG_LOAD_TITLE);
        fileChooser.getExtensionFilters().addAll(
                new FileChooser.ExtensionFilter(Messages.DIALOG_FILTER_JSON, Constants.JSON_EXTENSION),
                new FileChooser.ExtensionFilter(Messages.DIALOG_FILTER_ALL, "*.*"));

        File initialDirectory = new File(Constants.DATA_PATH);
        if (initialDirectory.exists() && initialDirectory.isDirectory()) {
            fileChooser.setInitialDirectory(initialDirectory);
        }

        return saveDialog
                ? fileChooser.showSaveDialog(ownerWindow)
                : fileChooser.showOpenDialog(ownerWindow);
    }

    private String formatRouteSummary(Route route) {
        return String.format(Locale.US, Messages.ROUTE_INFO_SUMMARY,
                route.getTotalDistanceKm(),
                Utils.formatDuration(route.getTotalDurationMinutes()));
    }

    private void updateDynamicRouteInfo(String summaryText, String turnByTurnInstructions, boolean expand) {
        if (dynamicRouteInfoTextArea == null || directionsPane == null) {
            return;
        }

        boolean hasContent = summaryText != null && !summaryText.isBlank();
        if (!hasContent) {
            dynamicRouteInfoTextArea.clear();
            directionsPane.setExpanded(false);
            directionsPane.setVisible(false);
            directionsPane.setManaged(false);
            return;
        }

        StringBuilder infoBuilder = new StringBuilder(summaryText);
        if (turnByTurnInstructions != null && !turnByTurnInstructions.isBlank()) {
            infoBuilder.append(Messages.ROUTE_INFO_DIRECTIONS_HEADER);
            infoBuilder.append(turnByTurnInstructions);
        }

        dynamicRouteInfoTextArea.setText(infoBuilder.toString());
        if (dynamicRouteInfoScrollPane != null) {
            dynamicRouteInfoScrollPane.setVisible(true);
            dynamicRouteInfoScrollPane.setManaged(true);
        }
        directionsPane.setVisible(true);
        directionsPane.setManaged(true);
        if (expand) {
            directionsPane.setExpanded(true);
        }
    }

    private void setDarkModeButtonIcon(boolean darkMode) {
        String iconName = darkMode ? "sun.png" : "moon.png";
        try (InputStream iconStream = getClass().getResourceAsStream("/tourrouteplanner/icons/" + iconName)) {
            if (iconStream != null) {
                ImageView imageView = new ImageView(new Image(iconStream));
                imageView.setFitHeight(20);
                imageView.setFitWidth(20);
                darkModeToggle.setGraphic(imageView);
                darkModeToggle.setText("");
                return;
            }
        } catch (Exception e) {
            log.debug("Could not load icon {}: {}", iconName, e.getMessage());
        }
        darkModeToggle.setGraphic(null);
        darkModeToggle.setText(darkMode ? Constants.LIGHT_MODE_EMOJI : Constants.DARK_MODE_EMOJI);
    }

    private void updateSearchPlaceholderVisibility() {
        if (searchPlaceholder != null) {
            boolean hasResults = !searchHelper.getSearchResults().isEmpty();
            searchPlaceholder.setVisible(!hasResults);
            searchPlaceholder.setManaged(!hasResults);
        }
    }

    private void updateButtonStates() {
        int placeCount = routeHelper.getCurrentRoutePlaces().size();
        boolean hasPlaces = placeCount > 0;
        boolean canFindRoute = placeCount >= Constants.MIN_ROUTE_PLACES;

        if (findRouteButton != null) {
            findRouteButton.setDisable(!canFindRoute);
        }
        if (clearAllButton != null) {
            clearAllButton.setDisable(!hasPlaces);
        }

        boolean hasSelection = routeTableView != null
                && routeTableView.getSelectionModel().getSelectedItem() != null;
        if (removeSelectedButton != null) {
            removeSelectedButton.setDisable(!hasSelection);
        }

        if (moveUpButton != null && moveDownButton != null) {
            int selectedIndex = routeTableView != null ? routeTableView.getSelectionModel().getSelectedIndex() : -1;
            moveUpButton.setDisable(selectedIndex <= 0);
            moveDownButton.setDisable(selectedIndex < 0 || selectedIndex >= placeCount - 1);
        }
    }

    // ==================== Lifecycle ====================

    public void shutdown() {
        if (searchHelper != null) {
            searchHelper.shutdown();
        }
        if (mapHelper != null) {
            mapHelper.shutdown();
        }
    }
}
