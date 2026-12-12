// Host Revenue & Reports Page
import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../../contexts/StoreContext';
import { stayApi, RevenueSummary } from '../../api/stayApi';
import { Booking } from '../../data';
import {
  Breadcrumb,
  Card,
  StatCard,
  Badge,
  Alert,
  SelectField,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  EmptyState,
} from '../../components';
import { formatVND } from '../../constants';
import {
  GraphUpArrow,
  CheckCircle,
  DoorClosed,
  CashStack,
  Percent,
  Wallet2,
  BarChartLine,
} from 'react-bootstrap-icons';

type PeriodType = 'ALL' | 'MONTH' | 'QUARTER';

function parseBookingYearMonth(b: Booking): { year: number; month: number } | null {
  const raw = b.checkOut || b.checkIn || b.createdAt;
  if (!raw) return null;
  const match = String(raw).trim().match(/^(\d{4})-(\d{2})/);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]) };
}

function matchesPeriod(
  b: Booking,
  periodType: PeriodType,
  year: number,
  month: number,
  quarter: number,
): boolean {
  if (periodType === 'ALL') return true;
  const ym = parseBookingYearMonth(b);
  if (!ym || ym.year !== year) return false;
  if (periodType === 'MONTH') return ym.month === month;
  return Math.ceil(ym.month / 3) === quarter;
}

const EMPTY_SUMMARY: RevenueSummary = {
  totalBookings: 0,
  totalRevenue: 0,
  platformFeeRate: 0.15,
  platformFee: 0,
  netRevenue: 0,
  count: 0,
  completedBookings: [],
  cancelledBookings: [],
  pendingBookings: [],
};

export default function HostRevenuePage() {
  const { currentUser } = useStore();
  const owner = currentUser?.username || 'host.demo';

  const [revData, setRevData] = useState<RevenueSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    stayApi.getRevenueSummary(owner).then(res => {
      if (!active) return;
      if (res.success && res.data) {
        setRevData(res.data);
      } else {
        setError(res.message || 'Không thể tải báo cáo doanh thu từ máy chủ.');
      }
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [owner]);

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentQuarter = Math.ceil(currentMonth / 3);

  const [periodType, setPeriodType] = useState<PeriodType>('ALL');
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [selectedQuarter, setSelectedQuarter] = useState<number>(currentQuarter);

  const feeRate = revData.platformFeeRate ?? 0.15;
  const feePercent = Math.round(feeRate * 100);
  const netPercent = 100 - feePercent;

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear]);
    [...(revData.completedBookings || []), ...(revData.cancelledBookings || []), ...(revData.pendingBookings || [])].forEach(
      (b) => {
        const ym = parseBookingYearMonth(b);
        if (ym && ym.year <= currentYear) years.add(ym.year);
      },
    );
    return Array.from(years).sort((a, b) => b - a);
  }, [revData, currentYear]);

  const maxSelectableMonth = selectedYear === currentYear ? currentMonth : 12;
  const maxSelectableQuarter = selectedYear === currentYear ? currentQuarter : 4;
  const effectiveMonth = Math.min(selectedMonth, maxSelectableMonth);
  const effectiveQuarter = Math.min(selectedQuarter, maxSelectableQuarter);

  const isFuturePeriod =
    periodType !== 'ALL' &&
    (selectedYear > currentYear ||
      (selectedYear === currentYear &&
        ((periodType === 'MONTH' && effectiveMonth > currentMonth) ||
          (periodType === 'QUARTER' && effectiveQuarter > currentQuarter))));

  const completedBookings = useMemo(() => {
    if (isFuturePeriod) return [];
    return (revData.completedBookings || []).filter((b) =>
      matchesPeriod(b, periodType, selectedYear, effectiveMonth, effectiveQuarter),
    );
  }, [revData.completedBookings, isFuturePeriod, periodType, selectedYear, effectiveMonth, effectiveQuarter]);

  const cancelledBookings = useMemo(() => {
    if (isFuturePeriod) return [];
    return (revData.cancelledBookings || []).filter((b) =>
      matchesPeriod(b, periodType, selectedYear, effectiveMonth, effectiveQuarter),
    );
  }, [revData.cancelledBookings, isFuturePeriod, periodType, selectedYear, effectiveMonth, effectiveQuarter]);

  const pendingBookings = useMemo(() => {
    if (isFuturePeriod) return [];
    return (revData.pendingBookings || []).filter((b) =>
      matchesPeriod(b, periodType, selectedYear, effectiveMonth, effectiveQuarter),
    );
  }, [revData.pendingBookings, isFuturePeriod, periodType, selectedYear, effectiveMonth, effectiveQuarter]);

  const totalRevenue =
    periodType === 'ALL'
      ? revData.totalRevenue
      : completedBookings.reduce((sum, b) => sum + (b.total || 0), 0);
  const platformFee = periodType === 'ALL' ? revData.platformFee : Math.round(totalRevenue * feeRate);
  const netRevenue = periodType === 'ALL' ? revData.netRevenue : totalRevenue - platformFee;

  const monthlyChartData = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, idx) => {
      const monthNum = idx + 1;
      const isFutureMonth = selectedYear > currentYear || (selectedYear === currentYear && monthNum > currentMonth);
      return {
        month: monthNum,
        label: `T${monthNum}`,
        gross: 0,
        net: 0,
        orders: 0,
        isFutureMonth,
      };
    });
    (revData.completedBookings || []).forEach((b) => {
      const ym = parseBookingYearMonth(b);
      if (!ym || ym.year !== selectedYear) return;
      const bucket = months[ym.month - 1];
      if (!bucket || bucket.isFutureMonth) return;
      bucket.gross += b.total || 0;
      bucket.orders += 1;
    });
    months.forEach((m) => {
      const fee = Math.round(m.gross * feeRate);
      m.net = m.gross - fee;
    });
    return months;
  }, [revData.completedBookings, selectedYear, currentYear, currentMonth, feeRate]);

  const maxMonthlyGross = Math.max(...monthlyChartData.map((m) => m.gross), 1);
  const periodLabel =
    periodType === 'ALL'
      ? 'Toàn thời gian'
      : periodType === 'MONTH'
        ? `Tháng ${effectiveMonth}/${selectedYear}`
        : `Quý ${effectiveQuarter}/${selectedYear}`;

  return (
    <div style={{ maxWidth: 1240, margin: '2rem auto', padding: '0 1.5rem' }}>
      <Breadcrumb
        items={[
          { label: 'Host Portal', to: '/host/properties' },
          { label: 'Báo cáo doanh thu tài chính' },
        ]}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem', margin: '1rem 0 1.5rem' }}>
        <div>
          <h1 style={{ fontSize: '1.85rem', fontWeight: 800, margin: '0 0 0.35rem', color: 'var(--color-text-primary)' }}>
            Báo cáo doanh thu &amp; Thống kê lưu trú
          </h1>
          <p style={{ margin: 0, color: 'var(--color-text-muted)', fontSize: '0.95rem' }}>
            Doanh thu được tổng hợp trực tiếp từ cơ sở dữ liệu theo các đơn đặt phòng đã hoàn tất kỳ lưu trú thực tế.
          </p>
        </div>

        {/* Period Filter Controls */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}>
          <div style={{ minWidth: 155 }}>
            <SelectField
              label="Kỳ báo cáo"
              value={periodType}
              onChange={(e) => setPeriodType(e.target.value as PeriodType)}
              options={[
                { value: 'ALL', label: 'Toàn thời gian' },
                { value: 'MONTH', label: 'Theo tháng' },
                { value: 'QUARTER', label: 'Theo quý' },
              ]}
            />
          </div>
          <div style={{ minWidth: 110 }}>
            <SelectField
              label="Năm"
              value={String(selectedYear)}
              onChange={(e) => {
                const nextYear = Number(e.target.value);
                setSelectedYear(nextYear);
                if (nextYear === currentYear) {
                  setSelectedMonth((prev) => Math.min(prev, currentMonth));
                  setSelectedQuarter((prev) => Math.min(prev, currentQuarter));
                }
              }}
              options={availableYears.map((y) => ({ value: String(y), label: String(y) }))}
            />
          </div>
          {periodType === 'MONTH' && (
            <div style={{ minWidth: 120 }}>
              <SelectField
                label="Tháng"
                value={String(effectiveMonth)}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                options={Array.from({ length: maxSelectableMonth }, (_, idx) => idx + 1).map((m) => ({
                  value: String(m),
                  label: `Tháng ${m}`,
                }))}
              />
            </div>
          )}
          {periodType === 'QUARTER' && (
            <div style={{ minWidth: 120 }}>
              <SelectField
                label="Quý"
                value={String(effectiveQuarter)}
                onChange={(e) => setSelectedQuarter(Number(e.target.value))}
                options={Array.from({ length: maxSelectableQuarter }, (_, idx) => idx + 1).map((q) => ({
                  value: String(q),
                  label: `Quý ${q}`,
                }))}
              />
            </div>
          )}
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: '1.5rem' }}>
          <Alert type="error" title="Không tải được dữ liệu doanh thu">
            {error}
          </Alert>
        </div>
      )}

      {/* Standard KPI Metric Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.25rem', marginBottom: '2rem' }}>
        <StatCard
          label="Doanh thu gộp"
          value={loading ? '...' : formatVND(totalRevenue)}
          sublabel={`Kỳ: ${periodLabel} · Tổng giá trị đơn hoàn tất`}
          accent="brand"
          icon={<CashStack />}
        />
        <StatCard
          label="Phí nền tảng phải trả"
          value={loading ? '...' : formatVND(platformFee)}
          sublabel={`Mức phí ${feePercent}% trên doanh thu gộp`}
          accent="warn"
          icon={<Percent />}
        />
        <StatCard
          label="Doanh thu thực nhận"
          value={loading ? '...' : formatVND(netRevenue)}
          sublabel={`Thực nhận ${netPercent}% sau khi trừ phí nền tảng`}
          accent="ok"
          icon={<Wallet2 />}
        />
        <StatCard
          label="Đơn lưu trú thành công"
          value={loading ? '...' : `${completedBookings.length} đơn`}
          sublabel={`Chưa tính doanh thu: ${cancelledBookings.length + pendingBookings.length} đơn (hủy & chờ duyệt)`}
          accent="info"
          icon={<CheckCircle />}
        />
      </div>

      {/* Monthly Revenue Chart Card */}
      <div style={{ marginBottom: '2rem' }}>
        <Card
          title={`Biểu đồ doanh thu theo tháng (${selectedYear})`}
          headerRight={
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--airbnb-pink)', display: 'inline-block' }} />
                Doanh thu gộp
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: '#10b981', display: 'inline-block' }} />
                Thực nhận ({netPercent}%)
              </span>
              <BarChartLine />
            </div>
          }
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: '0.6rem', alignItems: 'end', height: 210, paddingTop: '1.25rem' }}>
            {monthlyChartData.map((m) => {
              const grossHeight = m.gross > 0 ? Math.max(8, Math.round((m.gross / maxMonthlyGross) * 145)) : 3;
              const netHeight = m.net > 0 ? Math.max(6, Math.round((m.net / maxMonthlyGross) * 145)) : 3;
              const isHighlighted =
                !m.isFutureMonth &&
                ((periodType === 'MONTH' && m.month === effectiveMonth) ||
                  (periodType === 'QUARTER' && Math.ceil(m.month / 3) === effectiveQuarter));
              return (
                <div
                  key={m.month}
                  title={
                    m.isFutureMonth
                      ? `${m.label}/${selectedYear}: Chưa đến thời gian thống kê`
                      : `${m.label}/${selectedYear}: Gộp ${formatVND(m.gross)} | Thực nhận ${formatVND(m.net)} (${m.orders} đơn)`
                  }
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '0.45rem',
                    padding: '0.25rem 0.15rem',
                    borderRadius: 8,
                    opacity: m.isFutureMonth ? 0.45 : 1,
                    background: isHighlighted ? 'rgba(255, 56, 92, 0.08)' : 'transparent',
                  }}
                >
                  <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', whiteSpace: 'nowrap' }}>
                    {m.gross > 0 ? `${(m.gross / 1_000_000).toFixed(1)}M` : '—'}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 145 }}>
                    <div
                      style={{
                        width: 12,
                        height: grossHeight,
                        borderRadius: '4px 4px 0 0',
                        background: m.gross > 0 ? 'var(--airbnb-pink)' : 'var(--color-border)',
                        transition: 'height 0.25s ease',
                      }}
                    />
                    <div
                      style={{
                        width: 12,
                        height: netHeight,
                        borderRadius: '4px 4px 0 0',
                        background: m.net > 0 ? '#10b981' : 'var(--color-border)',
                        transition: 'height 0.25s ease',
                      }}
                    />
                  </div>
                  <span
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: isHighlighted ? 700 : 500,
                      color: isHighlighted ? 'var(--airbnb-pink)' : 'var(--color-text-secondary)',
                    }}
                  >
                    {m.label}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Completed Bookings Revenue Table Card */}
      <Card
        title="Danh sách đơn đã ghi nhận doanh thu"
        headerRight={
          <Badge variant="success" dot icon={<DoorClosed />}>
            COMPLETED
          </Badge>
        }
      >
        {completedBookings.length === 0 ? (
          <EmptyState
            compact
            icon={<GraphUpArrow />}
            title="Chưa có đơn nào hoàn tất"
            description="Chưa có đơn nào ở trạng thái COMPLETED trong kỳ báo cáo này."
          />
        ) : (
          <Table hover>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Mã đơn</TableHeaderCell>
                <TableHeaderCell>Khách lưu trú</TableHeaderCell>
                <TableHeaderCell>Cơ sở &amp; Phòng</TableHeaderCell>
                <TableHeaderCell>Khoảng ngày ở</TableHeaderCell>
                <TableHeaderCell>Doanh thu ghi nhận</TableHeaderCell>
                <TableHeaderCell align="right">Trạng thái</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {completedBookings.map(b => (
                <TableRow key={b.code}>
                  <TableCell>
                    <code style={{ background: 'var(--color-bg-muted)', padding: '2px 6px', borderRadius: 4, fontSize: '0.88rem' }}>
                      {b.code}
                    </code>
                  </TableCell>
                  <TableCell bold>{b.guestName}</TableCell>
                  <TableCell>
                    {b.propertyName} · <span style={{ color: 'var(--color-text-muted)' }}>{b.roomName}</span>
                  </TableCell>
                  <TableCell>
                    {b.checkIn} → {b.checkOut} ({b.nights} đêm)
                  </TableCell>
                  <TableCell bold style={{ color: 'var(--airbnb-pink)' }}>
                    {formatVND(b.total)}
                  </TableCell>
                  <TableCell align="right">
                    <Badge variant="completed" dot>
                      COMPLETED
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
