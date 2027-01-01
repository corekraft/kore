package dev.kore.lanes.queues

import dev.kore.lanes.api.ErrorBody
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

@RestControllerAdvice
class QueueStoreRefusalHandler {
    @ExceptionHandler(QueueStoreRefused::class)
    fun refused(refusal: QueueStoreRefused): ResponseEntity<ErrorBody> =
        ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(
            ErrorBody(
                code = "not-enabled",
                message = refusal.message ?: QUEUE_STORE_OFF_REFUSAL,
                next =
                    "Ask lanes-lead about lanes-weights; the flag stays off here until its criteria in " +
                        "apps/lanes/flags.yaml hold. Then call this route again.",
            ),
        )
}
