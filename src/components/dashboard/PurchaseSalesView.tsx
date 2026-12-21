'use client'

import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/Card'
import { ArrowUpRight, ShoppingCart, IndianRupee } from 'lucide-react'
import type { MaterialStats, SalesStats } from '@/types'

const fmtINR = (v: number) => `₹${(v || 0).toLocaleString()}`

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <p className="text-[11px] text-text-muted">{label}</p>
      <p className="text-sm font-semibold text-text-primary mt-0.5">{value}</p>
    </div>
  )
}

export function PurchaseSalesView({ material, sales }: { material: MaterialStats | null; sales: SalesStats | null }) {
  if (!material && !sales) return null

  const purchaseValue = Number(material?.purchaseOrders.totalAmount || 0)
  const salesOrderValue = Number(sales?.customerOrders.totalAmount || 0)
  const invoiced = Number(sales?.saleInvoices.totalAmount || 0)
  const openPOs = material
    ? (material.purchaseOrders.byStatus || []).reduce((s, r) => s + (r.status === 'closed' ? 0 : Number(r.count)), 0)
    : 0

  const max = Math.max(purchaseValue, salesOrderValue, 1)
  const purchasePct = Math.round((purchaseValue / max) * 100)
  const salesPct = Math.round((salesOrderValue / max) * 100)

  return (
    <section className="space-y-3">
      <div className="flex items-baseline gap-3 flex-wrap">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Purchase vs Sales</h4>
        <span className="text-xs text-text-muted/70">Side-by-side buying and selling for the selected period</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <Card>
          <CardContent className="py-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-primary/10 text-primary"><ShoppingCart className="w-4 h-4" /></div>
                <h3 className="text-xs font-semibold text-text-primary">Purchases</h3>
              </div>
              <Link href="/dashboard/material-management/purchase-orders" className="flex items-center gap-0.5 text-[11px] font-semibold text-secondary hover:underline">
                View orders <ArrowUpRight className="w-3 h-3" />
              </Link>
            </div>
            <div className="flex items-end justify-between">
              <p className="text-2xl font-bold text-text-primary">{fmtINR(purchaseValue)}</p>
              <span className="text-[11px] text-text-muted mb-1">order value</span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <Metric label="Orders placed" value={material?.purchaseOrders.total ?? 0} />
              <Metric label="Open POs" value={openPOs} />
              <Metric label="Goods received" value={material?.purchaseInwards.total ?? 0} />
              <Metric label="Suppliers" value={material?.vendors.total ?? 0} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="py-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-success/10 text-success"><IndianRupee className="w-4 h-4" /></div>
                <h3 className="text-xs font-semibold text-text-primary">Sales</h3>
              </div>
              <div className="flex items-center gap-2">
                <Link href="/dashboard/sales/customer-order" className="flex items-center gap-0.5 text-[11px] font-semibold text-secondary hover:underline">Orders <ArrowUpRight className="w-3 h-3" /></Link>
                <Link href="/dashboard/sales/sale-invoice" className="flex items-center gap-0.5 text-[11px] font-semibold text-secondary hover:underline">Invoices <ArrowUpRight className="w-3 h-3" /></Link>
              </div>
            </div>
            <div className="flex items-end justify-between">
              <p className="text-2xl font-bold text-text-primary">{fmtINR(salesOrderValue)}</p>
              <span className="text-[11px] text-text-muted mb-1">order value</span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <Metric label="Orders won" value={sales?.customerOrders.total ?? 0} />
              <Metric label="Invoices issued" value={sales?.saleInvoices.total ?? 0} />
              <Metric label="Invoiced so far" value={fmtINR(invoiced)} />
              <Metric label="Customers" value={sales?.customers.total ?? 0} />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="py-3">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-text-muted">Purchases <span className="font-semibold text-text-primary">{fmtINR(purchaseValue)}</span></span>
            <span className="text-text-muted">Sales <span className="font-semibold text-text-primary">{fmtINR(salesOrderValue)}</span></span>
          </div>
          <div className="flex h-2 rounded-full overflow-hidden bg-surface-muted">
            <div className="bg-primary" style={{ width: `${purchasePct}%` }} />
            <div className="bg-success" style={{ width: `${salesPct}%` }} />
          </div>
          <p className="mt-2 text-[11px] text-text-muted">
            Invoiced so far: <span className="font-semibold text-text-primary">{fmtINR(invoiced)}</span>
          </p>
        </CardContent>
      </Card>
    </section>
  )
}
