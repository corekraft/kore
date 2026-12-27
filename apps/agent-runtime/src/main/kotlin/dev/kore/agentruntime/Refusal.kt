package dev.kore.agentruntime

enum class Refusal(val word: String) {
    SUBSTRATE_CALL_FAILED("substrate-call-failed"),
    INSTALLER_CANNOT_RUN("installer-cannot-run"),
    INSTALLER_REFUSED("installer-refused"),
    INSTALLER_FAILED("installer-failed"),
    GUEST_WRITE_FAILED("guest-write-failed"),
    GUEST_CHECK_UNREADABLE("guest-check-unreadable"),
    GUEST_TEMP_FILE_LEFT("guest-temp-file-left"),
    RECORD_UNREADABLE("record-unreadable"),
}

const val UNKNOWN_CODE = "unknown"

private val GRPC_CODES = setOf(
    "OK",
    "Canceled",
    "Unknown",
    "InvalidArgument",
    "DeadlineExceeded",
    "NotFound",
    "AlreadyExists",
    "PermissionDenied",
    "ResourceExhausted",
    "FailedPrecondition",
    "Aborted",
    "OutOfRange",
    "Unimplemented",
    "Internal",
    "Unavailable",
    "DataLoss",
    "Unauthenticated",
)

private val RPC_CODE = Regex("rpc error: code = (\\w+)")

fun grpcCodeOf(stderr: String): String {
    val found = RPC_CODE.findAll(stderr).map { it.groupValues[1] }.distinct().toList()
    return found.singleOrNull()?.takeIf { it in GRPC_CODES } ?: UNKNOWN_CODE
}
