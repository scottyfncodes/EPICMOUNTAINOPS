import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { ErrorBoundary } from './components/ErrorBoundary'
import { StoreProvider } from './lib/store'
import { Home } from './pages/Home'
import { AnswerPage, AnswersIndex } from './pages/Answer'
import { Explore } from './pages/Explore'
import { DepartmentHub, DepartmentsIndex } from './pages/Departments'
import { NotFound } from './pages/NotFound'
import { PerkPage, PerksIndex } from './pages/Perks'
import { ProgramPage, ProgramsIndex } from './pages/Programs'
import { EquipmentDetail, GlossaryDetail, GlossaryIndex, SystemDetail, SystemsIndex } from './pages/Reference'
import { WorkflowsIndex } from './pages/Workflows'
import { PolicyPage } from './toolkit/Policy'
import { ProductsPage } from './toolkit/Products'
import { QuoteBuilder } from './toolkit/QuoteBuilder'
import { BindingPage, BindingsPage } from './toolkit/screening/Bindings'
import { BootsPage } from './toolkit/screening/Boots'
import { RejectsPage } from './toolkit/screening/Rejects'
import { ScreenPage } from './toolkit/screening/Screen'
import './styles/app.css'
import './styles/explorer.css'
import './styles/capture.css'
import './styles/review.css'
import './styles/atlas.css'
import './styles/stages.css'
import './styles/guide.css'
import './styles/toolkit.css'
import './styles/screening.css'
import './styles/programs.css'
import './styles/perks.css'

// Heavier, less-visited screens load on demand.
const WorkflowExplorer = lazy(() => import('./explorer/Explorer').then((m) => ({ default: m.WorkflowExplorer })))
const ReviewPage = lazy(() => import('./pages/Review').then((m) => ({ default: m.Review })))
const SearchPageLazy = lazy(() => import('./pages/Search').then((m) => ({ default: m.SearchPage })))
const AddInfoLazy = lazy(() => import('./pages/AddInfo').then((m) => ({ default: m.AddInfo })))

const Loading = ({ label }: { label: string }) => (
  <div className="loading" aria-busy="true">
    <div className="loading__ridge" />
    <p>{label}</p>
  </div>
)
const Review = () => (
  <Suspense fallback={<Loading label="Opening review…" />}>
    <ReviewPage />
  </Suspense>
)
const SearchPage = () => (
  <Suspense fallback={<Loading label="Opening search…" />}>
    <SearchPageLazy />
  </Suspense>
)
const AddInfo = () => (
  <Suspense fallback={<Loading label="Loading…" />}>
    <AddInfoLazy />
  </Suspense>
)

const Explorer = () => (
  <Suspense
    fallback={
      <div className="loading" aria-busy="true">
        <div className="loading__ridge" />
        <p>Opening workflow…</p>
      </div>
    }
  >
    <WorkflowExplorer />
  </Suspense>
)

const router = createBrowserRouter([
  {
    element: <AppShell />,
    errorElement: <ErrorBoundary.RouteError />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/answers', element: <AnswersIndex /> },
      { path: '/answers/:id', element: <AnswerPage /> },
      { path: '/programs', element: <ProgramsIndex /> },
      { path: '/programs/:id', element: <ProgramPage /> },
      { path: '/perks', element: <PerksIndex /> },
      { path: '/perks/:id', element: <PerkPage /> },
      { path: '/explore', element: <Explore /> },
      { path: '/departments', element: <DepartmentsIndex /> },
      { path: '/departments/:id', element: <DepartmentHub /> },
      { path: '/workflows', element: <WorkflowsIndex /> },
      { path: '/workflows/:id', element: <Explorer /> },
      { path: '/systems', element: <SystemsIndex /> },
      { path: '/systems/:id', element: <SystemDetail /> },
      { path: '/equipment', element: <SystemsIndex /> },
      { path: '/equipment/:id', element: <EquipmentDetail /> },
      { path: '/glossary', element: <GlossaryIndex /> },
      { path: '/glossary/:id', element: <GlossaryDetail /> },
      { path: '/review', element: <Review /> },
      { path: '/review/notes', element: <Review /> },
      { path: '/review/sources', element: <Review /> },
      { path: '/review/gaps', element: <Review /> },
      { path: '/review/deleted', element: <Review /> },
      { path: '/review/season', element: <Review /> },
      { path: '/review/integrity', element: <Review /> },
      { path: '/add', element: <AddInfo /> },
      { path: '/add/:kind', element: <AddInfo /> },
      { path: '/search', element: <SearchPage /> },
      { path: '/toolkit', element: <QuoteBuilder /> },
      { path: '/toolkit/products', element: <ProductsPage /> },
      { path: '/toolkit/policy', element: <PolicyPage /> },
      { path: '/toolkit/screen', element: <ScreenPage /> },
      { path: '/toolkit/bindings', element: <BindingsPage /> },
      { path: '/toolkit/bindings/:id', element: <BindingPage /> },
      { path: '/toolkit/rejects', element: <RejectsPage /> },
      { path: '/toolkit/boots', element: <BootsPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <StoreProvider>
        <RouterProvider router={router} />
      </StoreProvider>
    </ErrorBoundary>
  </StrictMode>,
)
