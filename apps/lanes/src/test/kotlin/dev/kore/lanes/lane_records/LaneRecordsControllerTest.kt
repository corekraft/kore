package dev.kore.lanes.lane_records

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.beans.factory.ObjectProvider
import org.springframework.http.HttpStatus

class LaneRecordsControllerTest {
    private val gate = mock(BearerGate::class.java)
    private val storeProvider = mock(ObjectProvider::class.java) as ObjectProvider<LaneRecordStore>
    private val store = mock(LaneRecordStore::class.java)
    private val controller = LaneRecordsController(storeProvider, gate) { it == LaneRecordsController.FLAG }

    private val refusal = ErrorBody(code = "forbidden", message = "m", next = "n")

    @Test
    fun `refuses a read of another lane with the verdict of the gate and asks the store nothing`() {
        given(gate.checkLane("Bearer t", "read-lane-record", "beta"))
            .willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, refusal))

        val response = controller.readRecord("beta", "Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(refusal)
        verifyNoInteractions(storeProvider)
    }

    @Test
    fun `refuses a write of another lane with the verdict of the gate and stores nothing`() {
        given(gate.checkLane("Bearer t", "write-lane-record", "beta"))
            .willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, refusal))

        val response = controller.updateRecord("beta", "Bearer t", """{"brief":"Brief of beta"}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(refusal)
        verifyNoInteractions(storeProvider)
    }

    @Test
    fun `reads only the lane named in the path`() {
        given(gate.checkLane("Bearer t", "read-lane-record", "alpha"))
            .willReturn(GateVerdict.Admitted("caller"))
        given(storeProvider.getIfAvailable()).willReturn(store)
        given(store.read("alpha")).willReturn(null)

        val response = controller.readRecord("alpha", "Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verify(store).read("alpha")
    }

    @Test
    fun `writes only the lane named in the path`() {
        given(gate.checkLane("Bearer t", "write-lane-record", "alpha"))
            .willReturn(GateVerdict.Admitted("caller"))
        given(storeProvider.getIfAvailable()).willReturn(store)

        controller.updateRecord("alpha", "Bearer t", """{"brief":"Brief of alpha"}""")

        verify(store).setBrief("alpha", "Brief of alpha")
    }
}
