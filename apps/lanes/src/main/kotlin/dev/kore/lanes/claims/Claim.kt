package dev.kore.lanes.claims

import com.fasterxml.jackson.annotation.JsonIgnore
import com.fasterxml.jackson.annotation.JsonValue
import java.time.Instant

enum class Role(
    @get:JsonValue
    val wire: String,
) {
    WORKER("worker"),
    ENVOY("envoy"),
    LANE_LEAD("lane-lead"),
}

enum class EndReason(
    @get:JsonValue
    val wire: String,
) {
    MERGED("merged"),
    GIVEN_BACK("given-back"),
    SANDBOX_GONE("sandbox-gone"),
}

enum class ClaimRefusal(val code: String) {
    LEAF_ALREADY_CLAIMED("leaf-already-claimed"),
    SANDBOX_HELD_BY_ANOTHER("sandbox-held-by-another"),
    CLAIM_NOT_FOUND("claim-not-found"),
    CLAIM_ALREADY_ENDED("claim-already-ended"),
}

data class Claim(
    val key: String,
    val leaf: Int,
    val sandbox: String,
    val role: Role,
    val startedAt: Instant,
    val endedAt: Instant?,
    val endReason: EndReason?,
    @get:JsonIgnore val holder: String? = null,
    @get:JsonIgnore val reasonText: String? = null,
    @get:JsonIgnore val endedBy: String? = null,
)

sealed interface ClaimOutcome {
    data class Done(val claim: Claim) : ClaimOutcome

    data class Refused(val refusal: ClaimRefusal) : ClaimOutcome
}

data class ClaimFilter(val open: Boolean? = null, val leaf: Int? = null)

class ClaimsFlagOff :
    RuntimeException(
        "Flag lanes-claims is off, so the claim store runs no SQL. Read its state with `harness flag progress --environment <env>`. It turns on only after its proof is recorded, through `harness flag activate`."
    )
