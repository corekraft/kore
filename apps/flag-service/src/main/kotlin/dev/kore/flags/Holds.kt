package dev.kore.flags

import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component

@Component
class HoldGate(@Value("\${flag-service.hold-gate}") private val mode: String) {
    init {
        check(mode == "closed" || mode == "none-built") {
            "flag-service.hold-gate must be closed or none-built, not \"$mode\""
        }
    }

    fun requireKnown() {
        if (mode == "closed") {
            throw ApiException(
                HttpStatus.SERVICE_UNAVAILABLE, "HOLD_UNKNOWN",
                "The service cannot tell whether hold all stands, because the hold mirror is not built (#5990). It refuses every change that raises a stage. A return still works.",
                retry = true,
            )
        }
    }
}
