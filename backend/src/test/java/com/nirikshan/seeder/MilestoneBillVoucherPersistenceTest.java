package com.nirikshan.seeder;

import com.nirikshan.entity.*;
import com.nirikshan.repository.*;
import jakarta.persistence.CascadeType;
import jakarta.persistence.OneToMany;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.geom.PrecisionModel;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.lang.reflect.Field;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MilestoneBillVoucherPersistenceTest {

    private static final GeometryFactory GEOMETRY_FACTORY = new GeometryFactory(new PrecisionModel(), 4326);

    @Mock private ConstituencyRepository constituencyRepository;
    @Mock private MPRepository mpRepository;
    @Mock private DistrictAuthorityRepository districtAuthorityRepository;
    @Mock private ImplementingAgencyRepository implementingAgencyRepository;
    @Mock private ContractorRecordRepository contractorRecordRepository;
    @Mock private ProjectRepository projectRepository;
    @Mock private WorkOrderRepository workOrderRepository;
    @Mock private EvidenceRecordRepository evidenceRecordRepository;
    @Mock private MeasurementBookRepository measurementBookRepository;
    @Mock private MbEntryRepository mbEntryRepository;
    @Mock private MilestoneBillRepository milestoneBillRepository;
    @Mock private BillItemRepository billItemRepository;
    @Mock private BillMbItemMappingRepository billMbItemMappingRepository;
    @Mock private PaymentVoucherRepository paymentVoucherRepository;
    @Mock private ProjectPhotoRepository projectPhotoRepository;
    @Mock private FieldInspectionReportRepository fieldInspectionReportRepository;

    private ProjectTreeSeederService seederService;

    @BeforeEach
    void setUp() {
        seederService = new ProjectTreeSeederService(
                constituencyRepository,
                mpRepository,
                districtAuthorityRepository,
                implementingAgencyRepository,
                contractorRecordRepository,
                projectRepository,
                workOrderRepository,
                evidenceRecordRepository,
                measurementBookRepository,
                mbEntryRepository,
                milestoneBillRepository,
                billItemRepository,
                billMbItemMappingRepository,
                paymentVoucherRepository,
                projectPhotoRepository,
                fieldInspectionReportRepository
        );
    }

    @Test
    @DisplayName("MilestoneBill.paymentVouchers cascades PERSIST/MERGE without REMOVE or ALL")
    void testMilestoneBillPaymentVouchersCascadeSafety() throws NoSuchFieldException {
        Field field = MilestoneBill.class.getDeclaredField("paymentVouchers");
        OneToMany ann = field.getAnnotation(OneToMany.class);
        assertNotNull(ann, "paymentVouchers must have @OneToMany");
        List<CascadeType> cascades = Arrays.asList(ann.cascade());
        assertTrue(cascades.contains(CascadeType.PERSIST), "Must cascade PERSIST");
        assertTrue(cascades.contains(CascadeType.MERGE), "Must cascade MERGE");
        assertFalse(cascades.contains(CascadeType.REMOVE), "Must NOT cascade REMOVE on financial vouchers");
        assertFalse(cascades.contains(CascadeType.ALL), "Must NOT cascade ALL on financial vouchers");
        assertFalse(ann.orphanRemoval(), "Must NOT enable orphanRemoval on financial vouchers");
    }

    @Test
    @DisplayName("Saving a MilestoneBill with one PaymentVoucher keeps bidirectional FK and synthetic PFMS ref")
    void testSeedProjectTreeSavesBillWithPaymentVoucherAndVerifiesFk() {
        Constituency constituency = new Constituency(UUID.randomUUID(), "Varanasi", "Uttar Pradesh", "LOK_SABHA");
        MP mp = new MP(UUID.randomUUID(), "Demo MP", "LOK_SABHA", LocalDate.of(2024, 1, 1), "Nodal");
        mp.setConstituency(constituency);
        DistrictAuthority da = new DistrictAuthority(UUID.randomUUID(), "Varanasi", "Uttar Pradesh", "DM", null);
        ImplementingAgency ia = new ImplementingAgency(UUID.randomUUID(), "PWD Varanasi", "PWD", "Varanasi", "Uttar Pradesh");
        ContractorRecord contractor = new ContractorRecord(UUID.randomUUID(), "Demo Contractor", ia, "CLASS_A");

        Point pt = GEOMETRY_FACTORY.createPoint(new Coordinate(82.9739, 25.3176));
        pt.setSRID(4326);
        Project project = new Project(
                UUID.randomUUID(), "MPLADS-2024-VNS-001", "Road Construction", "ROADS",
                constituency, mp, pt, "Varanasi", "Uttar Pradesh",
                BigDecimal.valueOf(1000000), BigDecimal.valueOf(1000000), LocalDate.of(2024, 1, 10)
        );

        UUID billId = UUID.randomUUID();
        MilestoneBill bill = new MilestoneBill(
                billId, project, "BILL-001", "RUNNING",
                BigDecimal.valueOf(250000), BigDecimal.valueOf(250000), BigDecimal.valueOf(25),
                LocalDate.of(2024, 3, 15)
        );

        PaymentVoucher voucher = new PaymentVoucher(
                UUID.randomUUID(), null, "VCHR-BILL-001",
                BigDecimal.valueOf(250000), LocalDate.of(2024, 3, 15)
        );
        voucher.setPfmsRefNumber("PFMS-TXN-BILL-001");
        bill.addPaymentVoucher(voucher);

        assertEquals(1, bill.getPaymentVouchers().size());
        assertSame(bill, voucher.getBill(), "addPaymentVoucher must set bill foreign key reference");
        assertEquals(billId, voucher.getBill().getId());
        assertTrue(voucher.getPfmsRefNumber().startsWith("PFMS-TXN-"));

        SyntheticEntityFactory.ProjectTreeData tree = new SyntheticEntityFactory.ProjectTreeData(
                project, constituency, mp, da, ia, contractor
        );
        tree.getMilestoneBills().add(bill);
        tree.getPaymentVouchers().add(voucher);

        when(projectRepository.findByWorkCode("MPLADS-2024-VNS-001")).thenReturn(Optional.empty());
        when(milestoneBillRepository.save(bill)).thenReturn(bill);

        ProjectTreeSeederService.SeederOutcome outcome = seederService.seedProjectTree(tree);

        assertEquals(ProjectTreeSeederService.Status.INSERTED, outcome.getStatus());
        verify(milestoneBillRepository, times(1)).save(bill);
        verify(paymentVoucherRepository, never()).save(any());
    }
}
