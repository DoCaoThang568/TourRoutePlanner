package tourrouteplanner.controller;

import javafx.animation.PauseTransition;
import javafx.application.Platform;
import javafx.collections.FXCollections;
import javafx.collections.ObservableList;
import javafx.geometry.Pos;
import javafx.scene.control.Alert;
import javafx.scene.control.Button;
import javafx.scene.control.Label;
import javafx.scene.control.ListCell;
import javafx.scene.control.ListView;
import javafx.scene.control.TextField;
import javafx.scene.control.Tooltip;
import javafx.scene.layout.HBox;
import javafx.scene.layout.Priority;
import javafx.scene.layout.VBox;
import javafx.util.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tourrouteplanner.model.Place;
import tourrouteplanner.service.IGeocodingService;
import tourrouteplanner.util.Constants;
import tourrouteplanner.util.Messages;
import tourrouteplanner.util.Utils;

import java.io.IOException;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BiConsumer;
import java.util.stream.Collectors;

/**
 * Helper class for managing place search, debounced suggestions, and search result display.
 */
public class SearchHelper {

    private static final Logger log = LoggerFactory.getLogger(SearchHelper.class);

    private final IGeocodingService geocodingService;
    private final ListView<Place> placeListView;
    private final ListView<String> suggestionsListView;
    private final TextField searchBox;
    private final Label statusLabel;
    private final BiConsumer<Boolean, String> loadingHandler;

    private final ObservableList<Place> searchResults = FXCollections.observableArrayList();
    private final ObservableList<String> searchSuggestions = FXCollections.observableArrayList();

    private final ScheduledExecutorService suggestionsScheduler;
    private ScheduledFuture<?> pendingSuggestionTask;
    private final AtomicInteger searchSeq = new AtomicInteger(0);
    private final AtomicInteger suggestionSeq = new AtomicInteger(0);
    private final PauseTransition hideSuggestionsDelay = new PauseTransition(Duration.millis(200));

    private PlaceAddCallback onPlaceAdd;
    private PlaceSelectCallback onPlaceSelect;

    @FunctionalInterface
    public interface PlaceAddCallback {
        void onAdd(Place place);
    }

    @FunctionalInterface
    public interface PlaceSelectCallback {
        void onSelect(Place place);
    }

    public SearchHelper(IGeocodingService geocodingService,
            TextField searchBox,
            ListView<Place> placeListView,
            ListView<String> suggestionsListView,
            Label statusLabel,
            BiConsumer<Boolean, String> loadingHandler) {
        this.geocodingService = geocodingService;
        this.searchBox = searchBox;
        this.placeListView = placeListView;
        this.suggestionsListView = suggestionsListView;
        this.statusLabel = statusLabel;
        this.loadingHandler = loadingHandler;

        this.suggestionsScheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
            Thread thread = new Thread(runnable, "search-suggestions");
            thread.setDaemon(true);
            return thread;
        });

        this.hideSuggestionsDelay.setOnFinished(e -> {
            if (!searchBox.isFocused() && !suggestionsListView.isFocused()) {
                hideSuggestions();
            }
        });
    }

    public void setOnPlaceAdd(PlaceAddCallback callback) {
        this.onPlaceAdd = callback;
    }

    public void setOnPlaceSelect(PlaceSelectCallback callback) {
        this.onPlaceSelect = callback;
    }

    public ObservableList<Place> getSearchResults() {
        return searchResults;
    }

    public void setupPlaceListView(ObservableList<Place> currentRoutePlaces) {
        placeListView.setItems(searchResults);
        placeListView.setCellFactory(param -> new ListCell<>() {
            private final Button addButton = new Button("Add");
            private final Label nameLabel = new Label();
            private final Label addressLabel = new Label();
            private final VBox vbox = new VBox(2);
            private final HBox hbox = new HBox(10);
            private final Tooltip tooltip = new Tooltip();

            {
                // Matches .add-button in styles.css
                addButton.getStyleClass().add("add-button");
                addButton.setMinWidth(68);
                addButton.setOnAction(event -> {
                    Place place = getItem();
                    if (place != null && onPlaceAdd != null) {
                        onPlaceAdd.onAdd(place);
                        placeListView.refresh();
                    }
                });

                nameLabel.getStyleClass().add("place-name");
                nameLabel.setWrapText(true);

                addressLabel.getStyleClass().add("place-address");
                addressLabel.setWrapText(true);

                vbox.getChildren().addAll(nameLabel, addressLabel);
                vbox.setMaxWidth(Double.MAX_VALUE);

                hbox.setAlignment(Pos.CENTER_LEFT);
                hbox.getChildren().addAll(vbox, addButton);
                HBox.setHgrow(vbox, Priority.ALWAYS);
            }

            @Override
            protected void updateItem(Place place, boolean empty) {
                super.updateItem(place, empty);
                if (empty || place == null) {
                    setText(null);
                    setGraphic(null);
                    setTooltip(null);
                } else {
                    nameLabel.setText(place.getName());
                    addressLabel.setText(place.getAddress());

                    boolean alreadyInRoute = currentRoutePlaces.contains(place);
                    addButton.setDisable(alreadyInRoute);
                    addButton.setText(alreadyInRoute ? "Added" : "Add");

                    tooltip.setText(place.getName() + (place.getAddress() != null && !place.getAddress().isBlank()
                            ? "\n" + place.getAddress()
                            : ""));
                    setTooltip(tooltip);
                    setGraphic(hbox);
                }
            }
        });

        placeListView.getSelectionModel().selectedItemProperty().addListener((obs, oldVal, newVal) -> {
            if (newVal != null && onPlaceSelect != null) {
                onPlaceSelect.onSelect(newVal);
            }
        });
    }

    public void setupSuggestionsListView() {
        suggestionsListView.setItems(searchSuggestions);
        suggestionsListView.setVisible(false);
        suggestionsListView.setManaged(false);

        suggestionsListView.setOnMouseClicked(event -> {
            String selectedSuggestion = suggestionsListView.getSelectionModel().getSelectedItem();
            if (selectedSuggestion != null && !selectedSuggestion.isEmpty()) {
                searchBox.setText(selectedSuggestion);
                hideSuggestions();
                handleSearch(selectedSuggestion);
            }
        });
    }

    public void setupSearchBoxListener() {
        searchBox.textProperty().addListener((observable, oldValue, newValue) -> {
            if (newValue != null && newValue.trim().length() >= Constants.MIN_SEARCH_CHARS) {
                fetchSearchSuggestions(newValue.trim());
            } else {
                cancelPendingSuggestion();
                hideSuggestions();
            }
        });

        searchBox.focusedProperty().addListener((observable, oldValue, newValue) -> {
            if (!newValue) {
                // Non-blocking FX delay allows click events on suggestion items to fire first
                hideSuggestionsDelay.playFromStart();
            } else {
                hideSuggestionsDelay.stop();
                String text = searchBox.getText();
                if (text != null && text.trim().length() >= Constants.MIN_SEARCH_CHARS
                        && !searchSuggestions.isEmpty()) {
                    showSuggestions();
                }
            }
        });
    }

    public void handleSearch(String query) {
        if (query == null || query.trim().isEmpty()) {
            searchSeq.incrementAndGet();
            searchResults.clear();
            hideSuggestions();
            return;
        }

        cancelPendingSuggestion();
        hideSuggestions();

        final int requestId = searchSeq.incrementAndGet();
        final String trimmedQuery = query.trim();

        if (loadingHandler != null) {
            loadingHandler.accept(true, Messages.STATUS_SEARCHING);
        }
        statusLabel.setText(Messages.STATUS_SEARCHING);

        CompletableFuture.supplyAsync(() -> {
            try {
                return geocodingService.searchPlaces(trimmedQuery);
            } catch (IOException e) {
                throw new CompletionException(e);
            }
        }).thenAcceptAsync(places -> {
            if (requestId != searchSeq.get()) {
                return; // Discard stale response
            }
            if (loadingHandler != null) {
                loadingHandler.accept(false, Messages.STATUS_READY);
            }
            searchResults.setAll(places);
            if (!places.isEmpty()) {
                placeListView.getSelectionModel().selectFirst();
                statusLabel.setText("Found " + places.size() + " result(s).");
            } else {
                statusLabel.setText("No places found for \"" + trimmedQuery + "\".");
            }
        }, Platform::runLater).exceptionally(ex -> {
            Platform.runLater(() -> {
                if (requestId != searchSeq.get()) {
                    return;
                }
                if (loadingHandler != null) {
                    loadingHandler.accept(false, Messages.STATUS_READY);
                }
                String errMsg = Utils.extractErrorMessage(ex);
                log.error("Search failed for '{}': {}", trimmedQuery, errMsg, ex);
                statusLabel.setText(Messages.ERROR_SEARCH_FAILED + errMsg);
                Utils.showAlert(Alert.AlertType.ERROR, Messages.ALERT_ERROR_TITLE,
                        Messages.ERROR_SEARCH_FAILED + errMsg);
            });
            return null;
        });
    }

    private void fetchSearchSuggestions(String query) {
        cancelPendingSuggestion();
        if (suggestionsScheduler.isShutdown()) {
            return;
        }

        final int requestId = suggestionSeq.incrementAndGet();
        pendingSuggestionTask = suggestionsScheduler.schedule(() -> {
            try {
                String normalizedQuery = Utils.normalizeForSearch(query);
                if (normalizedQuery == null || normalizedQuery.isEmpty()) {
                    Platform.runLater(this::hideSuggestions);
                    return;
                }

                List<Place> suggestedPlaces = geocodingService.searchPlaces(query);
                List<String> suggestions = suggestedPlaces.stream()
                        .map(Place::getName)
                        .distinct()
                        .limit(5)
                        .collect(Collectors.toList());

                Platform.runLater(() -> {
                    if (requestId != suggestionSeq.get() || !searchBox.isFocused()) {
                        return;
                    }
                    searchSuggestions.setAll(suggestions);
                    if (!suggestions.isEmpty()) {
                        showSuggestions();
                    } else {
                        hideSuggestions();
                    }
                });
            } catch (IOException e) {
                log.warn("Error fetching suggestions: {}", e.getMessage());
            }
        }, Constants.SEARCH_DEBOUNCE_MS, TimeUnit.MILLISECONDS);
    }

    private void cancelPendingSuggestion() {
        if (pendingSuggestionTask != null && !pendingSuggestionTask.isDone()) {
            pendingSuggestionTask.cancel(false);
        }
    }

    private void showSuggestions() {
        suggestionsListView.setVisible(true);
        suggestionsListView.setManaged(true);
    }

    private void hideSuggestions() {
        suggestionsListView.setVisible(false);
        suggestionsListView.setManaged(false);
    }

    public void shutdown() {
        hideSuggestionsDelay.stop();
        cancelPendingSuggestion();
        suggestionsScheduler.shutdownNow();
    }
}
