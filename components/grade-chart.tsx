'use client'

import {
  BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
  ResponsiveContainer, Cell, ReferenceLine, LabelList,
} from 'recharts'

export interface GradeChartRow {
  name: string
  grade: number
  letter: string
  color: string
  hasGrade: boolean
}

export default function GradeChart({ data }: { data: GradeChartRow[] }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} barSize={40} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b', fontWeight: 600 }} />
        <YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={(v) => `${v}%`} width={36} />
        <Tooltip
          cursor={{ fill: 'rgba(99,102,241,0.06)', radius: 6 }}
          contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 4px 16px rgba(0,0,0,0.08)', fontSize: 12 }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null
            const d = payload[0].payload as { name: string; grade: number; letter: string; color: string }
            return (
              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '8px 14px', boxShadow: '0 4px 16px rgba(0,0,0,0.08)' }}>
                <p style={{ fontWeight: 700, fontSize: 13, color: d.color }}>{d.grade.toFixed(1)}%</p>
                <p style={{ fontSize: 11, color: '#64748b' }}>{d.name} · {d.letter}</p>
              </div>
            )
          }}
        />
        <ReferenceLine y={90} stroke="#10b981" strokeDasharray="4 3" strokeWidth={1.5} label={{ value: 'A', position: 'right', fontSize: 10, fill: '#10b981', fontWeight: 700 }} />
        <ReferenceLine y={80} stroke="#3b82f6" strokeDasharray="4 3" strokeWidth={1.5} label={{ value: 'B', position: 'right', fontSize: 10, fill: '#3b82f6', fontWeight: 700 }} />
        <ReferenceLine y={70} stroke="#f59e0b" strokeDasharray="4 3" strokeWidth={1.5} label={{ value: 'C', position: 'right', fontSize: 10, fill: '#f59e0b', fontWeight: 700 }} />
        <Bar dataKey="grade" radius={[8, 8, 2, 2]}>
          {data.map((entry, i) => <Cell key={i} fill={entry.color} fillOpacity={entry.hasGrade ? 1 : 0.3} />)}
          <LabelList dataKey="letter" position="top" style={{ fontSize: 10, fontWeight: 700, fill: '#475569' }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}
