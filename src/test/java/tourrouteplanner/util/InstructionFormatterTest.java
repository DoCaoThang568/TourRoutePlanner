package tourrouteplanner.util;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class InstructionFormatterTest {

    private final InstructionFormatter formatter = new InstructionFormatter();

    @Test
    void formatsDepartAndTurn() {
        JsonObject depart = new JsonObject();
        depart.addProperty("type", "depart");
        depart.addProperty("modifier", "right");
        assertEquals("Depart right onto Trần Hưng Đạo",
                formatter.generateInstruction(depart, "Trần Hưng Đạo", ""));

        JsonObject turn = new JsonObject();
        turn.addProperty("type", "turn");
        turn.addProperty("modifier", "sharp left");
        assertEquals("Turn sharp left onto Hai Bà Trưng",
                formatter.generateInstruction(turn, "Hai Bà Trưng", ""));
    }

    @Test
    void formatsRoundaboutWithExit() {
        JsonObject roundabout = new JsonObject();
        roundabout.addProperty("type", "roundabout");
        roundabout.addProperty("exit", 2);
        assertEquals("Enter Vòng xoay Dân Chủ and take exit 2 onto Cách Mạng Tháng Tám",
                formatter.generateInstruction(roundabout, "Cách Mạng Tháng Tám", "Vòng xoay Dân Chủ"));
    }

    @Test
    void formatsArriveAndHandlesNull() {
        JsonObject arrive = new JsonObject();
        arrive.addProperty("type", "arrive");
        arrive.addProperty("modifier", "left");
        assertEquals("Arrive at Hồ Gươm (on the left)",
                formatter.generateInstruction(arrive, "Hồ Gươm", ""));
        assertEquals("", formatter.generateInstruction(null, "X", "Y"));
    }
}
