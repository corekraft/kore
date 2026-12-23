package dev.kore.agentruntime.guestexec

interface GuestExec {
    fun run(command: List<String>, stdin: ByteArray): GuestExecResult
}

data class GuestExecResult(val exitCode: Int, val output: String)
