package dev.kore.lanes.lane_records

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.redaction.refusal
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.springframework.beans.factory.ObjectProvider
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import tools.jackson.core.JacksonException
import tools.jackson.databind.json.JsonMapper

@RestController
class LaneRecordsController(
    private val storeProvider: ObjectProvider<LaneRecordStore>,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    @GetMapping("/lanes/{product}/record")
    fun readRecord(
        @PathVariable("product") product: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        gateOf(authorization, READ_SCOPE, product)?.let { return it }
        productRefusal(product)?.let { return it }

        val store = storeProvider.getIfAvailable() ?: return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(
                ErrorBody(
                    code = "no-durable-store",
                    message = "The lane records are not durable. Enable the ${FLAG} flag and configure the data source.",
                    next = "Contact the Lanes lead to enable the flag and data source.",
                )
            )

        val record = try {
            store.read(product)
        } catch (e: LaneRecordsFlagOff) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(
                    ErrorBody(
                        code = "no-durable-store",
                        message = "The lane records are not durable.",
                        next = "Contact the Lanes lead.",
                    )
                )
        }

        return if (record == null) {
            ResponseEntity.notFound().build<Any>()
        } else {
            ResponseEntity.ok(record)
        }
    }

    @PutMapping("/lanes/{product}/record")
    fun updateRecord(
        @PathVariable("product") product: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        gateOf(authorization, WRITE_SCOPE, product)?.let { return it }
        productRefusal(product)?.let { return it }

        val store = storeProvider.getIfAvailable() ?: return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(
                ErrorBody(
                    code = "no-durable-store",
                    message = "The lane records are not durable.",
                    next = "Contact the Lanes lead.",
                )
            )

        return try {
            val request = parseUpdateRequest(body)
            validateUpdateRequest(request)
            request.brief?.let { brief ->
                store.setBrief(product, brief)
            }
            request.state?.let { state ->
                store.setState(product, state)
            }
            val updated = store.read(product)
            ResponseEntity.ok(updated)
        } catch (e: InvalidUpdateRequest) {
            val status = if (e.error.code == "text-too-large") HttpStatus.PAYLOAD_TOO_LARGE else HttpStatus.BAD_REQUEST
            ResponseEntity.status(status).body(e.error)
        } catch (e: LaneRecordsFlagOff) {
            ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(
                    ErrorBody(
                        code = "no-durable-store",
                        message = "The lane records are not durable.",
                        next = "Contact the Lanes lead.",
                    )
                )
        }
    }

    private fun validateUpdateRequest(request: UpdateRequest) {
        request.brief?.let { brief ->
            if (brief.toByteArray(Charsets.UTF_8).size > MAX_SIZE) {
                throw InvalidUpdateRequest(
                    ErrorBody(
                        code = "text-too-large",
                        message = "The brief is larger than $MAX_SIZE bytes.",
                        next = "Send a brief of $MAX_SIZE bytes or fewer.",
                    )
                )
            }
            refusal(brief)?.let { reason ->
                throw InvalidUpdateRequest(
                    ErrorBody(
                        code = "text-refused",
                        message = "The brief contains a $reason. Do not send ${reason}s.",
                        next = "Remove the $reason from the brief and retry.",
                    )
                )
            }
        }
        request.state?.let { state ->
            if (state.toByteArray(Charsets.UTF_8).size > MAX_SIZE) {
                throw InvalidUpdateRequest(
                    ErrorBody(
                        code = "text-too-large",
                        message = "The state is larger than $MAX_SIZE bytes.",
                        next = "Send a state of $MAX_SIZE bytes or fewer.",
                    )
                )
            }
            refusal(state)?.let { reason ->
                throw InvalidUpdateRequest(
                    ErrorBody(
                        code = "text-refused",
                        message = "The state contains a $reason. Do not send ${reason}s.",
                        next = "Remove the $reason from the state and retry.",
                    )
                )
            }
        }
    }

    private fun gateOf(authorization: String?, scope: String, product: String): ResponseEntity<*>? {
        val verdict = gate.checkLane(authorization, scope, product)
        return if (verdict is GateVerdict.Refused) ResponseEntity.status(verdict.status).body(verdict.error) else null
    }

    private fun productRefusal(product: String): ResponseEntity<*>? =
        if (slugPattern.matches(product)) {
            null
        } else {
            ResponseEntity.badRequest().body(
                ErrorBody(
                    code = "bad-request",
                    message = "The product is not a slug. Send a lower-case slug such as `lanes`.",
                    next = "Send the request again with a product slug such as `lanes`.",
                )
            )
        }

    private fun parseUpdateRequest(body: String?): UpdateRequest {
        if (body.isNullOrBlank()) return UpdateRequest(null, null)
        val node = try {
            json.readTree(body)
        } catch (failure: JacksonException) {
            throw InvalidUpdateRequest(
                ErrorBody(
                    code = "bad-request",
                    message = "The body is not valid JSON. Send a JSON object with the fields brief and state.",
                    next = "Send the request again with a JSON object.",
                )
            )
        }
        if (!node.isObject) {
            throw InvalidUpdateRequest(
                ErrorBody(
                    code = "bad-request",
                    message = "The body is not a JSON object. Send a JSON object with the fields brief and state.",
                    next = "Send the request again with a JSON object.",
                )
            )
        }
        val brief = node.textOf("brief")
        val state = node.textOf("state")
        if (brief == null && state == null) {
            throw InvalidUpdateRequest(
                ErrorBody(
                    code = "bad-request",
                    message = "The body holds neither brief nor state. Send a JSON object with one or both fields.",
                    next = "Send the request again with a JSON object that holds brief and state.",
                )
            )
        }
        node.get("brief")?.let { if (!it.isString && !it.isNull) {
            throw InvalidUpdateRequest(
                ErrorBody(
                    code = "bad-request",
                    message = "The brief is not a string. Send a JSON object with the fields brief and state.",
                    next = "Send the request again with a JSON object.",
                )
            )
        }}
        node.get("state")?.let { if (!it.isString && !it.isNull) {
            throw InvalidUpdateRequest(
                ErrorBody(
                    code = "bad-request",
                    message = "The state is not a string. Send a JSON object with the fields brief and state.",
                    next = "Send the request again with a JSON object.",
                )
            )
        }}
        return UpdateRequest(brief, state)
    }

    companion object {
        const val FLAG = "lanes-lane-records"
        const val READ_SCOPE = "read-lane-record"
        const val WRITE_SCOPE = "write-lane-record"
        const val MAX_SIZE = 32768
        private val json = JsonMapper.builder().build()
    }
}

data class UpdateRequest(
    val brief: String?,
    val state: String?,
)

private val slugPattern = Regex("^[a-z0-9]+(-[a-z0-9]+)*$")

private fun tools.jackson.databind.JsonNode.textOf(field: String): String? =
    get(field)?.takeIf { it.isString }?.asString()
