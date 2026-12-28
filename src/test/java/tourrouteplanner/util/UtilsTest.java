package tourrouteplanner.util;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class UtilsTest {

    @Test
    void removeAccentsHandlesVietnameseIncludingDStroke() {
        assertEquals("Da Nang", Utils.removeAccents("Đà Nẵng"));
        assertEquals("Ho Hoan Kiem, Ha Noi", Utils.removeAccents("Hồ Hoàn Kiếm, Hà Nội"));
        assertEquals("dD", Utils.removeAccents("đĐ"));
        assertNull(Utils.removeAccents(null));
    }

    @Test
    void normalizeForSearchStripsAccentsAndPunctuation() {
        assertEquals("danang", Utils.normalizeForSearch("Đà Nẵng"));
        assertEquals("hanoi", Utils.normalizeForSearch("Hà Nội!"));
        assertEquals("tpthuduc", Utils.normalizeForSearch("TP. Thủ Đức"));
        assertNull(Utils.normalizeForSearch(null));
    }

    @Test
    void formatDurationFormatsMinutesAndHours() {
        assertEquals("0 min", Utils.formatDuration(0));
        assertEquals("18 min", Utils.formatDuration(17.6));
        assertEquals("1h", Utils.formatDuration(60));
        assertEquals("1h 25m", Utils.formatDuration(85));
    }

    @Test
    void isValidApiKeyRejectsPlaceholdersAndBlanks() {
        assertFalse(Utils.isValidApiKey(null));
        assertFalse(Utils.isValidApiKey("   "));
        assertFalse(Utils.isValidApiKey("YOUR_API_KEY"));
        assertFalse(Utils.isValidApiKey("YOUR_MAPTILER_API_KEY"));
        assertTrue(Utils.isValidApiKey("abc123realkey"));
    }

    @Test
    void stripTrailingSlashesRemovesAllTrailingSlashes() {
        assertEquals("http://localhost:8080", Utils.stripTrailingSlashes("http://localhost:8080///"));
        assertEquals("https://example.com", Utils.stripTrailingSlashes("https://example.com"));
        assertEquals("", Utils.stripTrailingSlashes(null));
    }

    @Test
    void escapeJavaScriptStringEscapesQuotesAndLineSeparators() {
        assertEquals("a\\'b\\\"c\\n\\u2028\\u2029", Utils.escapeJavaScriptString("a'b\"c\n\u2028\u2029"));
        assertEquals("", Utils.escapeJavaScriptString(null));
    }

    @Test
    void extractErrorMessageUnwrapsCause() {
        RuntimeException wrapped = new RuntimeException(new IOExceptionWithMsg("connection timed out"));
        assertEquals("connection timed out", Utils.extractErrorMessage(wrapped));
        assertEquals("IllegalStateException", Utils.extractErrorMessage(new IllegalStateException()));
        assertEquals("Unknown error", Utils.extractErrorMessage(null));
    }

    private static class IOExceptionWithMsg extends Exception {
        IOExceptionWithMsg(String message) {
            super(message);
        }
    }
}
