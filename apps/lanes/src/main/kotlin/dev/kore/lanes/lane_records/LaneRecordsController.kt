package dev.kore.lanes.lane_records

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.redaction.refusal
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.security.ProductClaim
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
        val verdict = gate.check(authorization, READ_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        val admitted = verdict as GateVerdict.Admitted
        productRefusal(product)?.let { return it }
        productClaimRefusal(admitted, product)?.let { return it }

        val store = storeProvider.getIfAvailable() ?: return noDataSource()

        val record = try {
            store.read(product)
        } catch (e: LaneRecordsFlagOff) {
            return ResponseEntity.notFound().build<Any>()
        }

        return if (record == null) {
            ResponseEntity.status(HttpStatus.NOT_FOUND).body(laneRecordNotFound(product))
        } else {
            ResponseEntity.ok(record)
        }
    }

    @PutMapping("/lanes/{product}/record")
    fun updateRecord(
        @PathVariable("product") product: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestHeader(IDEMPOTENCY_KEY_HEADER, required = false) idempotencyKey: String?,
        @RequestBody(required = false) body: String?,
    ): ResponseEntity<*> {
        if (!isOn(FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, WRITE_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        val admitted = verdict as GateVerdict.Admitted
        productRefusal(product)?.let { return it }
        productClaimRefusal(admitted, product)?.let { return it }

        val store = storeProvider.getIfAvailable() ?: return noDataSource()

        return try {
            if (body.isNullOrBlank()) {
                throw InvalidUpdateRequest(
                    ErrorBody(
                        code = "bad-request",
                        message = "The body is empty or missing. Send brief or state with the field version.",
                        next = "Send a JSON object with brief or state and the field version.",
                    )
                )
            }
            val key = parseIdempotencyKey(idempotencyKey)
            val request = parseUpdateRequest(body)
            validateUpdateRequest(request)
            when (val outcome = store.update(product, request.brief, request.state, request.version, key)) {
                is LaneRecordOutcome.Updated -> ResponseEntity.ok(outcome.record)
                is LaneRecordOutcome.Repeated -> ResponseEntity.ok(outcome.record)
                is LaneRecordOutcome.StaleVersion -> ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(staleVersion(product, request.version, outcome.current))
                LaneRecordOutcome.KeyReused -> ResponseEntity.badRequest().body(keyReused())
            }
        } catch (e: InvalidUpdateRequest) {
            val status = if (e.error.code == "text-too-large") HttpStatus.PAYLOAD_TOO_LARGE else HttpStatus.BAD_REQUEST
            ResponseEntity.status(status).body(e.error)
        } catch (e: LaneRecordsFlagOff) {
            ResponseEntity.notFound().build<Any>()
        }
    }

    private fun validateUpdateRequest(request: UpdateRequest) {
        request.brief?.let { brief ->
            if (brief.isEmpty()) {
                throw InvalidUpdateRequest(
                    ErrorBody(
                        code = "bad-request",
                        message = "The brief is empty.",
                        next = "Send a brief of 1 to $MAX_SIZE bytes.",
                    )
                )
            }
            if (brief.toByteArray(Charsets.UTF_8).size > MAX_SIZE) {
                throw InvalidUpdateRequest(
                    ErrorBody(
                        code = "text-too-large",
                        message = "The brief is larger than $MAX_SIZE bytes.",
                        next = "Send a brief of $MAX_SIZE bytes or fewer.",
                    )
                )
            }
            if (brief.contains('\u0000')) {
                throw InvalidUpdateRequest(
                    ErrorBody(
                        code = "bad-request",
                        message = "The brief contains a NUL character that the database cannot store.",
                        next = "Remove the NUL character from the brief and retry.",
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
            if (state.isEmpty()) {
                throw InvalidUpdateRequest(
                    ErrorBody(
                        code = "bad-request",
                        message = "The state is empty.",
                        next = "Send a state of 1 to $MAX_SIZE bytes.",
                    )
                )
            }
            if (state.toByteArray(Charsets.UTF_8).size > MAX_SIZE) {
                throw InvalidUpdateRequest(
                    ErrorBody(
                        code = "text-too-large",
                        message = "The state is larger than $MAX_SIZE bytes.",
                        next = "Send a state of $MAX_SIZE bytes or fewer.",
                    )
                )
            }
            if (state.contains('\u0000')) {
                throw InvalidUpdateRequest(
                    ErrorBody(
                        code = "bad-request",
                        message = "The state contains a NUL character that the database cannot store.",
                        next = "Remove the NUL character from the state and retry.",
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

    private fun productClaimRefusal(admitted: GateVerdict.Admitted, product: String): ResponseEntity<*>? =
        when (val claim = admitted.productClaim) {
            is ProductClaim.One ->
                if (claim.product == product) {
                    null
                } else {
                    ResponseEntity.status(HttpStatus.FORBIDDEN).body(
                        ErrorBody(
                            code = "forbidden",
                            message = "The token claim `kore_product` holds `${claim.product}`, which is not this product `$product`. Lanes lets a caller read and write only the lane of its own product.",
                            next = "Send the request to /lanes/${claim.product}/record with this token, or send a token whose `kore_product` claim is `$product`.",
                        )
                    )
                }
            ProductClaim.Missing ->
                ResponseEntity.status(HttpStatus.FORBIDDEN).body(
                    ErrorBody(
                        code = "forbidden",
                        message = "The token holds no `kore_product` claim. Lanes takes the product of a lane record only from the claim `kore_product`.",
                        next = "Send a token whose client declares `kore_product` as the slug of one product. A person token and a client for several products hold no claim.",
                    )
                )
            ProductClaim.NotOneString ->
                ResponseEntity.status(HttpStatus.FORBIDDEN).body(
                    ErrorBody(
                        code = "forbidden",
                        message = "The token claim `kore_product` is not one string. Lanes accepts only one product slug in the claim `kore_product`.",
                        next = "Ask Identity to set the claim `kore_product` to one product slug string, not a list or another value.",
                    )
                )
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

    private fun noDataSource(): ResponseEntity<*> =
        ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .body(
                ErrorBody(
                    code = "no-durable-store",
                    message = "Lanes has no data source, so it cannot store lane records. Set spring.datasource.url to configure one.",
                    next = "Set spring.datasource.url, or the environment variable SPRING_DATASOURCE_URL, to a PostgreSQL JDBC URL, then send the request again.",
                )
            )

    private fun laneRecordNotFound(product: String) =
        ErrorBody(
            code = "lane-record-not-found",
            message = "Product `$product` has no lane record.",
            next = "Write the brief and state with PUT /lanes/$product/record and the field version 0.",
        )

    private fun staleVersion(product: String, sent: Long, current: Long) =
        ErrorBody(
            code = "version-stale",
            message = "The version $sent of the lane record of $product is not the current version $current. Lanes stored no lane record.",
            next = "Read GET /lanes/$product/record, then send the request again with a new Idempotency-Key and the version that GET /lanes/$product/record shows. If the product has no record, send version 0.",
        )

    private fun keyReused() =
        ErrorBody(
            code = "bad-request",
            message = "Refused, key reused: the Idempotency-Key completed for another lane record change. Lanes keeps completed keys with their results in the database, and versions are stored in the database.",
            next = "Send the change again with a new Idempotency-Key for a new change, or with the same product, brief, state and version as the first call.",
        )

    private fun parseIdempotencyKey(header: String?): String {
        if (header.isNullOrEmpty()) {
            throw InvalidUpdateRequest(
                ErrorBody(
                    code = "bad-request",
                    message = "The call has no Idempotency-Key header. Send the header Idempotency-Key with a new key of 1 to 64 characters for each new change.",
                    next = "Send the request again with an Idempotency-Key header of 1 to 64 characters, and the same key on each retry of the same change.",
                )
            )
        }
        if (header.length > MAX_KEY_CHARACTERS) {
            throw InvalidUpdateRequest(
                ErrorBody(
                    code = "bad-request",
                    message = "The Idempotency-Key is longer than $MAX_KEY_CHARACTERS characters. Send a key of 1 to $MAX_KEY_CHARACTERS characters.",
                    next = "Send the request again with a shorter Idempotency-Key of 1 to $MAX_KEY_CHARACTERS characters.",
                )
            )
        }
        return header
    }

    private fun parseUpdateRequest(body: String): UpdateRequest {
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
        node.get("brief")?.let { if (!it.isString && !it.isNull) {
            throw InvalidUpdateRequest(
                ErrorBody(
                    code = "bad-request",
                    message = "The brief is not a string. Send a JSON object with the fields brief and state.",
                    next = "Send brief as a JSON string, or omit the field.",
                )
            )
        }}
        node.get("state")?.let { if (!it.isString && !it.isNull) {
            throw InvalidUpdateRequest(
                ErrorBody(
                    code = "bad-request",
                    message = "The state is not a string. Send a JSON object with the fields brief and state.",
                    next = "Send state as a JSON string, or omit the field.",
                )
            )
        }}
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
        val version = node.get("version")
        if (version == null || !version.isIntegralNumber || !version.canConvertToLong() || version.asLong() < 0) {
            throw InvalidUpdateRequest(
                ErrorBody(
                    code = "bad-request",
                    message = "The version is missing or is not a whole number of zero or more. Send the field version as a JSON integer, the version that GET /lanes/{product}/record shows for the product.",
                    next = "Read GET /lanes/{product}/record, then send the request again with the version of the product in the field version. If the product has no record, send version 0.",
                )
            )
        }
        return UpdateRequest(brief, state, version.asLong())
    }

    companion object {
        const val FLAG = "lanes-lane-records"
        const val READ_SCOPE = "read-lane-record"
        const val WRITE_SCOPE = "write-lane-record"
        const val IDEMPOTENCY_KEY_HEADER = "Idempotency-Key"
        const val MAX_SIZE = 32768
        const val MAX_KEY_CHARACTERS = 64
        private val json = JsonMapper.builder().build()
    }
}

data class UpdateRequest(
    val brief: String?,
    val state: String?,
    val version: Long,
)

private val slugPattern = Regex("^[a-z0-9]+(-[a-z0-9]+)*$")

private fun tools.jackson.databind.JsonNode.textOf(field: String): String? =
    get(field)?.takeIf { it.isString }?.asString()
