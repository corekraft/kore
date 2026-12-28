package dev.kore.credentialprovider

import com.google.protobuf.ByteString
import io.grpc.Grpc
import io.grpc.Metadata
import io.grpc.Server
import io.grpc.ServerCall
import io.grpc.ServerCallHandler
import io.grpc.ServerInterceptor
import io.grpc.ServerInterceptors
import io.grpc.Status
import io.grpc.netty.NettyServerBuilder
import io.grpc.stub.StreamObserver
import substrate.credprovider.v1.CredentialProviderGrpc
import substrate.credprovider.v1.FetchSecretRequest
import substrate.credprovider.v1.FetchSecretResponse
import java.io.IOException
import java.nio.file.Path
import java.security.cert.X509Certificate
import java.time.Clock
import java.time.Duration
import java.util.concurrent.Callable
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import javax.net.ssl.SSLPeerUnverifiedException

private const val FETCH_LIMIT_MILLIS = 3500L
private const val FINISH_LIMIT_MILLIS = 500L
private const val URI_NAME_TYPE = 6
private val CONNECTION_MAX_AGE: Duration = Duration.ofMinutes(10)
private val CONNECTION_GRACE: Duration = Duration.ofSeconds(5)

class RunningServer internal constructor(private val server: Server) : AutoCloseable {
    val port: Int
        get() = server.port

    fun awaitTermination() {
        server.awaitTermination()
    }

    override fun close() {
        server.shutdownNow()
        server.awaitTermination(5, TimeUnit.SECONDS)
    }
}

fun startIfEnabled(
    settings: ProviderSettings,
    grants: WorkerGrants,
    store: SecretStore,
    maxConnectionAge: Duration = CONNECTION_MAX_AGE,
    writeLine: (String) -> Unit,
): RunningServer? {
    if (!settings.enabled) return null
    val bundle = settings.bundlePath!!
    val clientCa = settings.clientCaPath!!
    checkTlsFile(ProviderSettings.TLS_BUNDLE, bundle, "a PEM file that holds the server certificate and its key") {
        BundleKeyManager(bundle, writeLine).getCertificateChain(null)
        BundleKeyManager(bundle, writeLine).getPrivateKey(null)
    }
    checkTlsFile(ProviderSettings.CLIENT_CA, clientCa, "a PEM file of the CA that signs client certificates") {
        ClientCaTrustManager(clientCa, writeLine).acceptedIssuers
    }
    val provider = CredentialProvider(grants, store, settings.atespace, Clock.systemUTC(), writeLine)
    val service = ServerInterceptors.intercept(
        CredentialProviderService(provider, writeLine),
        ClientIdentityInterceptor(settings.clientSpiffeId, writeLine),
    )
    val sslContext = serverSslContext(bundle, clientCa, writeLine)
    val server = try {
        NettyServerBuilder.forPort(settings.port)
            .sslContext(sslContext)
            .maxConnectionAge(maxConnectionAge.toMillis(), TimeUnit.MILLISECONDS)
            .maxConnectionAgeGrace(CONNECTION_GRACE.toMillis(), TimeUnit.MILLISECONDS)
            .addService(service)
            .build()
            .start()
    } catch (bind: IOException) {
        throw IllegalStateException(
            "${ProviderSettings.PORT} is ${settings.port}, which cannot be bound: ${bind.message}. Set it to a free port.",
            bind,
        )
    }
    return RunningServer(server)
}

internal fun limitLine(uri: String, actorSpiffeId: String): String =
    "credential fetch of ${escaped(uri)} for ${escaped(actorSpiffeId)} did not finish within " +
        "$FETCH_LIMIT_MILLIS milliseconds, so the caller got no value. No decision line of this fetch " +
        "is written after this line. Check that Grants and OpenBao answer in time."

internal fun finishLimitLine(uri: String, actorSpiffeId: String): String =
    "credential fetch of ${escaped(uri)} for ${escaped(actorSpiffeId)} wrote its decision line before the limit, " +
        "but did not finish within $FINISH_LIMIT_MILLIS milliseconds after it. The decision line stands, " +
        "but the caller got no value. Check the CPU, the memory and the log output of the provider, then retry the fetch."

private fun checkTlsFile(variable: String, path: Path, whatItHolds: String, load: () -> Unit) {
    try {
        load()
    } catch (failure: Exception) {
        throw IllegalStateException(
            "$variable is \"$path\", which cannot be read as a TLS file: ${failure.message}. Set $variable to $whatItHolds.",
            failure,
        )
    }
}

internal class CredentialProviderService(
    private val provider: CredentialProvider,
    private val writeLine: (String) -> Unit,
) : CredentialProviderGrpc.CredentialProviderImplBase() {
    private val fetches = Executors.newCachedThreadPool { task -> Thread(task).apply { isDaemon = true } }

    override fun fetchSecret(request: FetchSecretRequest, responder: StreamObserver<FetchSecretResponse>) {
        val ticket = FetchTicket()
        val deadline = Deadline.afterMillis(FETCH_LIMIT_MILLIS)
        val fetch = fetches.submit(Callable { provider.fetch(request.uri, request.actorSpiffeId, ticket, deadline) })
        val result = answerOf(fetch, ticket, deadline, request)
        when (result) {
            is FetchResult.Value -> {
                responder.onNext(
                    FetchSecretResponse.newBuilder().setOpaqueBytes(ByteString.copyFrom(result.bytes)).build(),
                )
                responder.onCompleted()
            }
            is FetchResult.Refused ->
                responder.onError(Status.PERMISSION_DENIED.withDescription("the fetch is refused").asRuntimeException())
            else -> responder.onError(Status.UNAVAILABLE.asRuntimeException())
        }
    }

    private fun answerOf(
        fetch: Future<FetchResult>,
        ticket: FetchTicket,
        deadline: Deadline,
        request: FetchSecretRequest,
    ): FetchResult? =
        try {
            fetch.get(deadline.remainingNanos(), TimeUnit.NANOSECONDS)
        } catch (limit: TimeoutException) {
            deadline.expire()
            if (ticket.close()) {
                finishedAnswer(fetch, request)
            } else {
                fetch.cancel(true)
                writeLine(limitLine(request.uri, request.actorSpiffeId))
                null
            }
        } catch (failed: ExecutionException) {
            faultAnswer(failed)
        }

    internal fun finishedAnswer(fetch: Future<FetchResult>, request: FetchSecretRequest): FetchResult? =
        try {
            fetch.get(FINISH_LIMIT_MILLIS, TimeUnit.MILLISECONDS)
        } catch (limit: TimeoutException) {
            fetch.cancel(true)
            writeLine(finishLimitLine(request.uri, request.actorSpiffeId))
            null
        } catch (failed: ExecutionException) {
            faultAnswer(failed)
        }

    private fun faultAnswer(failed: ExecutionException): FetchResult? {
        val fault = failed.cause as? ProviderFault ?: throw failed
        writeLine(fault.message.orEmpty())
        return null
    }
}

internal class ClientIdentityInterceptor(
    private val expected: String,
    private val writeLine: (String) -> Unit,
) : ServerInterceptor {
    override fun <Req, Resp> interceptCall(
        call: ServerCall<Req, Resp>,
        headers: Metadata,
        next: ServerCallHandler<Req, Resp>,
    ): ServerCall.Listener<Req> {
        if (!carries(call)) {
            writeLine(
                "client refused: the client certificate must hold exactly one URI name, which must equal $expected. " +
                    "Set ${ProviderSettings.CLIENT_SPIFFE_ID} to the SPIFFE ID of the client, " +
                    "or give the client a certificate with exactly that one URI name.",
            )
            call.close(Status.PERMISSION_DENIED, Metadata())
            return object : ServerCall.Listener<Req>() {}
        }
        return next.startCall(call, headers)
    }

    private fun carries(call: ServerCall<*, *>): Boolean {
        val session = call.attributes.get(Grpc.TRANSPORT_ATTR_SSL_SESSION) ?: return false
        val certificate = try {
            session.peerCertificates.firstOrNull() as? X509Certificate
        } catch (unverified: SSLPeerUnverifiedException) {
            null
        } ?: return false
        val uriNames = certificate.subjectAlternativeNames.orEmpty().filter { name ->
            (name[0] as? Int) == URI_NAME_TYPE
        }
        return uriNames.size == 1 && uriNames.single()[1] == expected
    }
}
