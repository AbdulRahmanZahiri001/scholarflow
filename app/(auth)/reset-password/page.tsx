'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/lib/auth-context'
import { supabase } from '@/lib/supabase'

// The email link signs the student in, so a missing user means the link failed.
export default function ResetPasswordPage() {
  const router = useRouter()
  const { user, loading } = useAuth()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (password.length < 8) return setError('Use at least 8 characters.')
    if (password !== confirm) return setError('Passwords do not match.')
    setSaving(true)
    setError(null)
    const { error: updateError } = await supabase.auth.updateUser({ password })
    if (updateError) {
      setError(updateError.message)
      setSaving(false)
      return
    }
    router.replace('/dashboard')
    router.refresh()
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">Choose a new password</h1>
        {loading ? (
          <p className="mt-3 text-sm text-slate-500">Checking your reset link...</p>
        ) : !user ? (
          <>
            <p className="mt-3 text-sm text-slate-600">
              This reset link is expired, already used, or was opened in a different browser. Please request a new one.
            </p>
            <Link href="/login" className="mt-5 inline-block text-sm font-semibold text-emerald-600 hover:text-emerald-700">
              Back to sign in
            </Link>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <p className="text-sm text-slate-500">For {user.email}</p>
            <div>
              <Label htmlFor="new-password" className="mb-1.5 block text-xs">New password</Label>
              <Input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <div>
              <Label htmlFor="confirm-password" className="mb-1.5 block text-xs">Repeat new password</Label>
              <Input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            </div>
            {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
            <Button type="submit" variant="gradient" className="w-full" disabled={saving}>
              {saving ? 'Saving...' : 'Save password'}
            </Button>
          </form>
        )}
      </div>
    </main>
  )
}
