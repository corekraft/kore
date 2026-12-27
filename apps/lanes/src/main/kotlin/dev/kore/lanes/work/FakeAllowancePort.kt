package dev.kore.lanes.work

class FakeAllowancePort : AllowancePort {
    private val allowedGives = mutableSetOf<Pair<String, Int>>()
    private val calls = mutableListOf<AllowanceCall>()

    val recordedCalls: List<AllowanceCall>
        get() = calls.toList()

    fun allowGive(sandboxId: String, ticketNumber: Int) {
        allowedGives.add(sandboxId to ticketNumber)
    }

    override fun allowGive(sandboxId: String, ticketNumber: Int): AllowanceResult {
        calls.add(AllowanceCall(sandboxId, ticketNumber))

        return if ((sandboxId to ticketNumber) in allowedGives) {
            AllowanceResult.Allowed
        } else {
            AllowanceResult.Refused("work-not-allowed")
        }
    }
}

data class AllowanceCall(val sandboxId: String, val ticketNumber: Int)
