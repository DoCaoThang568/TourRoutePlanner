package tourrouteplanner.controller;

import javafx.application.Platform;
import javafx.collections.FXCollections;
import javafx.collections.ObservableList;
import javafx.scene.control.Alert;
import javafx.scene.control.ButtonType;
import javafx.scene.control.Label;
import javafx.scene.control.TableCell;
import javafx.scene.control.TableColumn;
import javafx.scene.control.TableView;
import javafx.scene.control.cell.PropertyValueFactory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tourrouteplanner.model.Place;
import tourrouteplanner.model.Route;
import tourrouteplanner.service.IRoutingService;
import tourrouteplanner.util.Constants;
import tourrouteplanner.util.Messages;
import tourrouteplanner.util.Utils;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.function.BiConsumer;

/**
 * Helper class for managing route table operations.
 * Handles adding/removing places, reordering, fixed-order routing, and TSP optimization.
 */
public class RouteHelper {

    private static final Logger log = LoggerFactory.getLogger(RouteHelper.class);

    private final IRoutingService routingService;
    private final TableView<Place> routeTableView;
    private final TableColumn<Place, Integer> indexColumn;
    private final TableColumn<Place, String> nameColumn;
    private final TableColumn<Place, String> addressColumn;
    private final Label statusLabel;
    private final BiConsumer<Boolean, String> loadingHandler;

    private final ObservableList<Place> currentRoutePlaces = FXCollections.observableArrayList();
    private boolean routeCalculated = false;

    private RouteUpdateCallback onRouteUpdate;
    private MapRefreshCallback onMapRefresh;
    private PlaceSelectCallback onPlaceSelect;
    private Runnable onClearConfirmed;

    @FunctionalInterface
    public interface RouteUpdateCallback {
        void onUpdate(Route route);
    }

    @FunctionalInterface
    public interface MapRefreshCallback {
        void onRefresh(List<Place> places);
    }

    @FunctionalInterface
    public interface PlaceSelectCallback {
        void onSelect(Place place);
    }

    public RouteHelper(IRoutingService routingService,
            TableView<Place> routeTableView,
            TableColumn<Place, Integer> indexColumn,
            TableColumn<Place, String> nameColumn,
            TableColumn<Place, String> addressColumn,
            Label statusLabel,
            BiConsumer<Boolean, String> loadingHandler) {
        this.routingService = routingService;
        this.routeTableView = routeTableView;
        this.indexColumn = indexColumn;
        this.nameColumn = nameColumn;
        this.addressColumn = addressColumn;
        this.statusLabel = statusLabel;
        this.loadingHandler = loadingHandler;
    }

    public void setOnRouteUpdate(RouteUpdateCallback callback) {
        this.onRouteUpdate = callback;
    }

    public void setOnMapRefresh(MapRefreshCallback callback) {
        this.onMapRefresh = callback;
    }

    public void setOnPlaceSelect(PlaceSelectCallback callback) {
        this.onPlaceSelect = callback;
    }

    public void setOnClearConfirmed(Runnable callback) {
        this.onClearConfirmed = callback;
    }

    public ObservableList<Place> getCurrentRoutePlaces() {
        return currentRoutePlaces;
    }

    public boolean isRouteCalculated() {
        return routeCalculated;
    }

    public void setRouteCalculated(boolean calculated) {
        this.routeCalculated = calculated;
    }

    public void setupRouteTableView() {
        indexColumn.setCellFactory(column -> new TableCell<>() {
            @Override
            protected void updateItem(Integer item, boolean empty) {
                super.updateItem(item, empty);
                setText(empty ? null : String.valueOf(getIndex() + 1));
            }
        });

        nameColumn.setCellValueFactory(new PropertyValueFactory<>("name"));
        addressColumn.setCellValueFactory(new PropertyValueFactory<>("address"));

        nameColumn.setCellFactory(this::createWrappingCell);
        addressColumn.setCellFactory(this::createWrappingCell);

        routeTableView.setItems(currentRoutePlaces);

        routeTableView.getSelectionModel().selectedItemProperty().addListener((obs, oldVal, newVal) -> {
            if (newVal != null && onPlaceSelect != null) {
                onPlaceSelect.onSelect(newVal);
            }
        });
    }

    private TableCell<Place, String> createWrappingCell(TableColumn<Place, String> column) {
        return new TableCell<>() {
            private final Label label = new Label();

            {
                label.setWrapText(true);
                label.maxWidthProperty().bind(column.widthProperty().subtract(24));
                label.prefWidthProperty().bind(column.widthProperty().subtract(24));
            }

            @Override
            protected void updateItem(String item, boolean empty) {
                super.updateItem(item, empty);
                if (empty || item == null) {
                    setText(null);
                    setGraphic(null);
                } else {
                    label.setText(item);
                    setText(null);
                    setGraphic(label);
                }
            }
        };
    }

    public boolean addPlace(Place place) {
        if (place == null) {
            return false;
        }
        if (currentRoutePlaces.contains(place)) {
            Utils.showAlert(Alert.AlertType.INFORMATION, Messages.ALERT_INFO_TITLE, Messages.WARN_PLACE_EXISTS);
            return false;
        }

        currentRoutePlaces.add(place);
        statusLabel.setText("Added: " + place.getName());
        return true;
    }

    public void removeSelected() {
        Place selected = routeTableView.getSelectionModel().getSelectedItem();
        if (selected == null) {
            Utils.showAlert(Alert.AlertType.INFORMATION, Messages.ALERT_INFO_TITLE, Messages.ERROR_SELECT_REMOVE);
            return;
        }

        currentRoutePlaces.remove(selected);
        statusLabel.setText("Removed: " + selected.getName());

        if (onMapRefresh != null) {
            onMapRefresh.onRefresh(new ArrayList<>(currentRoutePlaces));
        }

        if (routeCalculated) {
            if (currentRoutePlaces.size() >= Constants.MIN_ROUTE_PLACES) {
                findRoute();
            } else {
                routeCalculated = false;
                routingService.setLastRoute(null);
                if (onRouteUpdate != null) {
                    onRouteUpdate.onUpdate(null);
                }
            }
        }
    }

    public void clearAll() {
        if (currentRoutePlaces.isEmpty()) {
            return;
        }

        Alert confirm = new Alert(Alert.AlertType.CONFIRMATION);
        confirm.setTitle(Messages.ALERT_CONFIRM_TITLE);
        confirm.setHeaderText("Clear all places?");
        confirm.setContentText(Messages.WARN_CLEAR_ALL);

        confirm.showAndWait().ifPresent(response -> {
            if (response == ButtonType.OK) {
                currentRoutePlaces.clear();
                routeCalculated = false;
                routingService.setLastRoute(null);
                statusLabel.setText(Messages.STATUS_CLEARED);

                if (onClearConfirmed != null) {
                    onClearConfirmed.run();
                } else if (onRouteUpdate != null) {
                    onRouteUpdate.onUpdate(null);
                }
            }
        });
    }

    public void moveUp() {
        int selectedIndex = routeTableView.getSelectionModel().getSelectedIndex();
        if (selectedIndex > 0) {
            swapAndRefresh(selectedIndex, selectedIndex - 1);
        } else if (selectedIndex == 0) {
            statusLabel.setText(Messages.STATUS_AT_FIRST);
        }
    }

    public void moveDown() {
        int selectedIndex = routeTableView.getSelectionModel().getSelectedIndex();
        if (selectedIndex >= 0 && selectedIndex < currentRoutePlaces.size() - 1) {
            swapAndRefresh(selectedIndex, selectedIndex + 1);
        } else if (selectedIndex == currentRoutePlaces.size() - 1) {
            statusLabel.setText(Messages.STATUS_AT_LAST);
        }
    }

    private void swapAndRefresh(int fromIndex, int toIndex) {
        Place selected = currentRoutePlaces.remove(fromIndex);
        currentRoutePlaces.add(toIndex, selected);
        routeTableView.getSelectionModel().select(toIndex);

        if (onMapRefresh != null) {
            onMapRefresh.onRefresh(new ArrayList<>(currentRoutePlaces));
        }
        if (onPlaceSelect != null) {
            onPlaceSelect.onSelect(selected);
        }

        if (routeCalculated && currentRoutePlaces.size() >= Constants.MIN_ROUTE_PLACES) {
            findRoute();
        }
    }

    /**
     * Calculates a route preserving the current table order.
     */
    public void findRoute() {
        executeRouting(false);
    }

    /**
     * Optimizes visiting order (keeping stop #1 fixed) via OSRM /trip/v1 and renders the route.
     */
    public void findOptimalRoute() {
        executeRouting(true);
    }

    private void executeRouting(boolean optimizeOrder) {
        if (currentRoutePlaces.size() < Constants.MIN_ROUTE_PLACES) {
            Utils.showAlert(Alert.AlertType.INFORMATION, Messages.ALERT_INFO_TITLE, Messages.ERROR_MIN_PLACES);
            routeCalculated = false;
            routingService.setLastRoute(null);
            if (onRouteUpdate != null) {
                onRouteUpdate.onUpdate(null);
            }
            return;
        }

        String loadingMsg = optimizeOrder ? Messages.STATUS_OPTIMIZING_ROUTE : Messages.STATUS_CALCULATING_ROUTE;
        if (loadingHandler != null) {
            loadingHandler.accept(true, loadingMsg);
        }
        statusLabel.setText(loadingMsg);

        List<Place> snapshot = new ArrayList<>(currentRoutePlaces);
        CompletableFuture.supplyAsync(() -> {
            try {
                return optimizeOrder
                        ? routingService.getOptimalRoute(snapshot)
                        : routingService.getRoute(snapshot);
            } catch (IOException e) {
                throw new CompletionException(e);
            }
        }).thenAcceptAsync(route -> {
            if (loadingHandler != null) {
                loadingHandler.accept(false, Messages.STATUS_READY);
            }

            if (route != null && route.getCoordinates() != null && !route.getCoordinates().isEmpty()) {
                routeCalculated = true;
                if (optimizeOrder && route.getWaypoints() != null
                        && route.getWaypoints().size() == currentRoutePlaces.size()) {
                    currentRoutePlaces.setAll(route.getWaypoints());
                    routeTableView.refresh();
                    if (onMapRefresh != null) {
                        onMapRefresh.onRefresh(new ArrayList<>(currentRoutePlaces));
                    }
                }
                if (onRouteUpdate != null) {
                    onRouteUpdate.onUpdate(route);
                }
                statusLabel.setText(optimizeOrder ? Messages.STATUS_OPTIMAL_ROUTE_FOUND : Messages.STATUS_ROUTE_FOUND);
            } else {
                routeCalculated = false;
                routingService.setLastRoute(null);
                statusLabel.setText(Messages.ERROR_ROUTE_FAILED);
                Utils.showAlert(Alert.AlertType.ERROR, Messages.ALERT_ERROR_TITLE, Messages.ERROR_ROUTE_FAILED);
                if (onRouteUpdate != null) {
                    onRouteUpdate.onUpdate(null);
                }
            }
        }, Platform::runLater).exceptionally(ex -> {
            Platform.runLater(() -> {
                if (loadingHandler != null) {
                    loadingHandler.accept(false, Messages.STATUS_READY);
                }
                String errMsg = Utils.extractErrorMessage(ex);
                log.error("Error connecting to routing service: {}", errMsg, ex);
                statusLabel.setText(Messages.ERROR_ROUTE_FAILED);
                Utils.showAlert(Alert.AlertType.ERROR, Messages.ALERT_ERROR_TITLE,
                        Messages.ERROR_ROUTE_CONNECT + errMsg);
                routeCalculated = false;
                routingService.setLastRoute(null);
                if (onRouteUpdate != null) {
                    onRouteUpdate.onUpdate(null);
                }
            });
            return null;
        });
    }

    public void setPlaces(List<Place> places) {
        currentRoutePlaces.setAll(places);
    }

    public Route getLastRoute() {
        return routingService.getLastRoute();
    }

    public void setLastRoute(Route route) {
        routingService.setLastRoute(route);
    }
}
