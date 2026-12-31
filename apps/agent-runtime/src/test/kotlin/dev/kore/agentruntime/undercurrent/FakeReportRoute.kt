package dev.kore.agentruntime.undercurrent

class FakeReportRoute : ReportPort {
    val sent = mutableListOf<SandboxReport>()
    var answer: ReportAnswer = ReportAnswer.Accepted

    override fun send(report: SandboxReport): ReportAnswer {
        sent += report
        return answer
    }
}
