'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, FileText, Loader2, Package } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { getProducts, getSaleInvoices } from '@/lib/api'
import type { ProductDetail, SaleInvoice } from '@/types'
import { useAuthStore } from '@/store/authStore'

const LATEST_LIMIT = 5
const PRODUCT_FETCH_LIMIT = '25'

const invoiceListHref = '/dashboard/sales/sale-invoice'
const productListHref = '/dashboard/engineering/product-detail'

function canView(permissions: string[] | undefined, permission: string) {
  return Boolean(
    permissions?.includes('ALL_ACCESS') ||
    permissions?.includes('SYSTEM_ADMIN') ||
    permissions?.includes(permission),
  )
}

function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
}

function formatMoney(value: number | null | undefined) {
  if (value == null || Number.isNaN(Number(value))) return '—'
  return `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function invoiceBadgeVariant(status: string | null | undefined) {
  const key = (status || '').toLowerCase()
  if (['paid', 'completed', 'issued', 'invoiced'].includes(key)) return 'success' as const
  if (['cancelled', 'rejected', 'overdue'].includes(key)) return 'danger' as const
  if (['pending', 'draft'].includes(key)) return 'warning' as const
  return 'info' as const
}

function approvalBadgeVariant(status: string | null | undefined) {
  const key = (status || '').toLowerCase()
  if (key === 'approved') return 'success' as const
  if (key === 'closed') return 'danger' as const
  return 'warning' as const
}

function LoadingState() {
  return (
    <div className="flex min-h-[210px] items-center justify-center text-xs text-text-muted">
      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
      Loading...
    </div>
  )
}

export function RecentInvoicesProducts() {
  const permissions = useAuthStore((s) => s.user?.permissions)
  const canViewInvoices = canView(permissions, 'SALES_SALE_INVOICE_VIEW')
  const canViewProducts = canView(permissions, 'ENGINEERING_PRODUCT_VIEW')

  const [invoices, setInvoices] = useState<SaleInvoice[]>([])
  const [products, setProducts] = useState<ProductDetail[]>([])
  const [invoicesLoading, setInvoicesLoading] = useState(true)
  const [productsLoading, setProductsLoading] = useState(true)
  const [invoicesError, setInvoicesError] = useState(false)
  const [productsError, setProductsError] = useState(false)

  useEffect(() => {
    if (!canViewInvoices) return
    let active = true
    getSaleInvoices({ page: '1', limit: String(LATEST_LIMIT) })
      .then((res) => {
        if (active) setInvoices((res.data ?? []).slice(0, LATEST_LIMIT))
      })
      .catch(() => {
        if (active) setInvoicesError(true)
      })
      .finally(() => {
        if (active) setInvoicesLoading(false)
      })
    return () => { active = false }
  }, [canViewInvoices])

  useEffect(() => {
    if (!canViewProducts) return
    let active = true
    getProducts({ page: '1', limit: PRODUCT_FETCH_LIMIT })
      .then((res) => {
        if (!active) return
        const seen = new Set<string>()
        const latest = (res.data ?? []).filter((product) => {
          if (seen.has(product.productNo)) return false
          seen.add(product.productNo)
          return true
        })
        setProducts(latest.slice(0, LATEST_LIMIT))
      })
      .catch(() => {
        if (active) setProductsError(true)
      })
      .finally(() => {
        if (active) setProductsLoading(false)
      })
    return () => { active = false }
  }, [canViewProducts])

  if (!canViewInvoices && !canViewProducts) return null

  return (
    <section className="space-y-4">
      <div className="flex items-baseline gap-3 flex-wrap">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Recent Activity</h4>
        <span className="text-xs text-text-muted/70">Latest invoices and products added to the system</span>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {canViewInvoices && (
          <Card className="h-full">
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="rounded-lg bg-primary/10 p-2 text-primary">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs font-semibold text-text-primary">Latest Invoices</h3>
                    <p className="text-[11px] text-text-muted">Newest sales invoices</p>
                  </div>
                </div>
                <Link href={invoiceListHref} className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-secondary hover:underline">
                  View all <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </CardHeader>
            <CardContent className="py-1.5">
              {invoicesLoading ? (
                <LoadingState />
              ) : invoicesError ? (
                <div className="flex min-h-[210px] items-center justify-center text-xs text-error">
                  Could not load latest invoices.
                </div>
              ) : invoices.length === 0 ? (
                <div className="flex min-h-[210px] items-center justify-center text-xs text-text-muted">
                  No invoices yet.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {invoices.map((invoice) => (
                    <div key={invoice.id} className="flex items-start justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-xs font-semibold text-text-primary">{invoice.invoiceNumber}</p>
                          {invoice.status && (
                            <Badge variant={invoiceBadgeVariant(invoice.status)} className="shrink-0">{invoice.status}</Badge>
                          )}
                        </div>
                        <p className="truncate text-[11px] text-text-muted">{invoice.customerName}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs font-semibold text-text-primary">
                          {formatMoney(invoice.totalAmount ?? invoice.amount)}
                        </p>
                        <p className="text-[11px] text-text-muted">{formatDate(invoice.date)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {canViewProducts && (
          <Card className="h-full">
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="rounded-lg bg-secondary/10 p-2 text-secondary">
                    <Package className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs font-semibold text-text-primary">Latest Products</h3>
                    <p className="text-[11px] text-text-muted">Newest product revisions</p>
                  </div>
                </div>
                <Link href={productListHref} className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-secondary hover:underline">
                  View all <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </CardHeader>
            <CardContent className="py-1.5">
              {productsLoading ? (
                <LoadingState />
              ) : productsError ? (
                <div className="flex min-h-[210px] items-center justify-center text-xs text-error">
                  Could not load latest products.
                </div>
              ) : products.length === 0 ? (
                <div className="flex min-h-[210px] items-center justify-center text-xs text-text-muted">
                  No products yet.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {products.map((product) => (
                    <div key={product.id} className="flex items-start justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-xs font-semibold text-text-primary">{product.productNo}</p>
                          <Badge variant={product.status === 'Inactive' ? 'danger' : 'success'} className="shrink-0">
                            {product.status || 'Active'}
                          </Badge>
                        </div>
                        <p className="truncate text-[11px] text-text-muted">
                          {product.name}{product.internalPn ? ` · ${product.internalPn}` : ''}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Badge variant={approvalBadgeVariant(product.approvalStatus)}>
                            {product.approvalStatus || 'Pending'}
                          </Badge>
                        </div>
                        <p className="mt-1 text-[11px] text-text-muted">
                          Rev {product.revision || '-'} · {formatDate(product.createdAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </section>
  )
}
