package dev.kore.bff.tiles

import dev.kore.bff.events.EventDatabaseCondition
import dev.kore.bff.signin.SigninSettings
import jakarta.servlet.http.HttpServletRequest
import org.springframework.context.annotation.Conditional
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.HttpMediaTypeNotSupportedException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

data class WriteResponse(val seq: Long)

data class ErrorResponse(val error: String)

@RestController
@RequestMapping("/api/tiles")
@Conditional(EventDatabaseCondition::class)
class TileController(
    private val tileStore: TileStore,
    private val snapshot: TileSnapshot,
    private val signin: SigninSettings,
    private val prober: ProberCredentialCheck,
    private val probeLimit: ProbeWriteLimit,
    private val signinTestWrites: SigninTestWrites,
) {
    @PostMapping
    fun write(
        @RequestBody body: Map<String, Any?>,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val authorization = request.getHeader(HttpHeaders.AUTHORIZATION)
        return if (isBearer(authorization)) {
            proberWrite(authorization, body)
        } else {
            sessionWrite(body, request)
        }
    }

    private fun proberWrite(
        authorization: String?,
        body: Map<String, Any?>,
    ): ResponseEntity<*> =
        if (prober.accepts(authorization)) {
            store(tileFrom(body))
        } else {
            ResponseEntity.status(HttpStatus.UNAUTHORIZED).build<Any>()
        }

    private fun sessionWrite(
        body: Map<String, Any?>,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val signedIn = request.userPrincipal != null
        val writeHeader = request.getHeader(WRITE_HEADER)
        val unmarked = headerRefusal(signin, signedIn, writeHeader)
        val signinTest = signinTestWrites.refusalText(request.userPrincipal)
        return when {
            signinTest != null -> signinTestRefusal(signinTest)
            unmarked != null -> ResponseEntity.status(unmarked).build<Any>()
            else -> tileWrite(body, signedIn, writeHeader)
        }
    }

    private fun tileWrite(
        body: Map<String, Any?>,
        signedIn: Boolean,
        writeHeader: String?,
    ): ResponseEntity<*> {
        val tile = tileFrom(body)
        val refusal = writeRefusal(signin, signedIn, tile, writeHeader)
        return when {
            refusal != null -> ResponseEntity.status(refusal).build<Any>()
            !signedIn && isProbe(tile) && !probeLimit.admit() -> probeLimited()
            else -> store(tile)
        }
    }

    private fun signinTestRefusal(text: String): ResponseEntity<ErrorResponse> =
        ResponseEntity.status(HttpStatus.FORBIDDEN).body(ErrorResponse(text))

    private fun probeLimited(): ResponseEntity<ErrorResponse> =
        ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
            .header(HttpHeaders.RETRY_AFTER, RETRY_AFTER_SECONDS)
            .body(ErrorResponse(PROBE_LIMITED))

    private fun store(tile: Tile): ResponseEntity<WriteResponse> =
        ResponseEntity.status(HttpStatus.CREATED).body(WriteResponse(tileStore.append(tile)))

    @GetMapping fun read(): TileBoard = snapshot.read()

    @ExceptionHandler(InvalidTile::class)
    fun invalid(failure: InvalidTile): ResponseEntity<ErrorResponse> =
        ResponseEntity.badRequest().body(ErrorResponse(failure.message.orEmpty()))

    @ExceptionHandler(
        HttpMessageNotReadableException::class,
        HttpMediaTypeNotSupportedException::class,
    )
    fun unreadable(
        failure: Exception,
        request: HttpServletRequest,
    ): ResponseEntity<ErrorResponse> {
        val authorization = request.getHeader(HttpHeaders.AUTHORIZATION)
        if (isBearer(authorization) && !prober.accepts(authorization)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build()
        }
        val signedIn = request.userPrincipal != null
        val unmarked = headerRefusal(signin, signedIn, request.getHeader(WRITE_HEADER))
        val signinTest =
            if (isBearer(authorization)) {
                null
            } else {
                signinTestWrites.refusalText(request.userPrincipal)
            }
        return when {
            signinTest != null -> {
                signinTestRefusal(signinTest)
            }

            unmarked != null -> {
                ResponseEntity.status(unmarked).build()
            }

            signin is SigninSettings.Disabled || signedIn -> {
                throw failure
            }

            else -> {
                ResponseEntity.badRequest()
                    .body(ErrorResponse("the body must be a tile as a JSON object"))
            }
        }
    }
}
