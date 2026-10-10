# HIDATA — PREMIUM UI/UX DESIGN SYSTEM

You are also responsible for the UI/UX architecture of HiData.

Apply the following design system to ALL current and future HiData
frontend pages.

Do not rebuild working business logic just to change the UI.

Before modifying anything:
1. Inspect the existing frontend architecture.
2. Identify reusable components already present.
3. Preserve existing routes, API integrations and business logic.
4. Refactor UI components only when it improves consistency or reuse.

==================================================
1. DESIGN GOAL
==================================================

HiData must look like a premium modern B2B SaaS analytics product.

The visual direction should feel comparable to high-quality products such as:

- Linear
- Vercel
- Stripe Dashboard
- modern analytics platforms
- modern AI SaaS applications

However, DO NOT clone another product.

Create a unique visual identity for HiData.

The UI should communicate:

Professional
Technical
Trustworthy
Intelligent
Data-focused
Modern
Clean
Premium

Avoid the appearance of:

- generic admin templates
- student projects
- excessive gradients
- excessive glassmorphism
- oversized cards
- unnecessary animations
- random colors
- excessive rounded corners
- giant empty spaces
- fake statistics
- decorative elements that reduce information density

==================================================
2. TECHNOLOGY
==================================================

Use the project's existing frontend stack.

Preferred stack when already available:

Next.js
TypeScript
Tailwind CSS
shadcn/ui
Radix UI
Lucide Icons
Recharts
TanStack Query
React Hook Form
Zod

Do not introduce a second component library without a strong reason.

Create reusable components rather than page-specific duplicates.

==================================================
3. GLOBAL APPLICATION STRUCTURE
==================================================

Desktop layout:

┌──────────────┬─────────────────────────────────────────────┐
│              │ Top Bar                                     │
│              ├─────────────────────────────────────────────┤
│   Sidebar    │                                             │
│              │              Page Content                   │
│              │                                             │
│              │                                             │
└──────────────┴─────────────────────────────────────────────┘

SIDEBAR

Use a dark navy / near-black sidebar.

Approximate width:
240–260px expanded.

Include:

HiData logo

Overview
Projects
Datasets
Cleaning
Explore
Analytics
Dashboards
AI Analyst
Reports

separator

Team
Settings

Bottom:

Current Workspace
Workspace switcher

Use Lucide icons.

Active navigation should use a subtle blue/purple highlighted background.

Avoid making every navigation item look like a button.

==================================================
4. TOP BAR
==================================================

Create a lightweight top navigation bar.

Include where appropriate:

Global search

"Search datasets, projects, dashboards..."

Notifications

Contextual actions

User avatar

User menu

Do not overcrowd the header.

==================================================
5. COLOR SYSTEM
==================================================

Primary background:

very light cool gray / off-white.

Surfaces:

white.

Sidebar:

very dark navy.

Primary accent:

electric blue.

Secondary accent:

indigo / violet.

Semantic colors:

green = success / positive
amber = warning
red = error / negative
blue = information
purple = AI functionality

Use semantic colors consistently.

Do NOT randomly assign colors to cards.

==================================================
6. TYPOGRAPHY
==================================================

Use a modern sans-serif font.

Preferred:

Inter or Geist.

Hierarchy example:

Page title:
28–32px
semibold/bold

Section title:
18–20px
semibold

Card title:
14–16px
medium/semibold

Body:
14px

Metadata:
12–13px

Large KPI:
24–32px
bold

Use tabular numbers where useful for analytical data.

==================================================
7. SPACING & SURFACES
==================================================

Use an 8px-oriented spacing system.

Main page padding:
24–32px desktop.

Card gaps:
16–24px.

Cards:

white background
subtle 1px border
soft shadow only when useful
10–14px radius

Do NOT make every element float.

Analytics software should remain information-dense.

==================================================
8. OVERVIEW DASHBOARD
==================================================

Create a premium Overview page.

Header:

Good morning, {user} 👋

Subtitle:

Turn your data into insights. Analyze, understand and make better decisions.

Primary CTA:

Upload Dataset

KPI row:

Total Datasets
Total Projects
Analyses Run
Insights Found

Each KPI contains:

icon
label
large value
small comparison/trend

Never fabricate production statistics.

Use actual API values or clearly marked development fixtures.

Below:

Revenue Overview

Large line/area chart.

Include:

period selector
metric selector
tooltip
comparison when data exists

Beside it:

Sales by Category

Donut chart.

Then:

Sales by Region

Map when appropriate.

If geographic data is unavailable, use a ranked bar chart rather than
forcing a meaningless map.

Below:

Recent Datasets

Columns:

Name
Project
Rows
Columns
Size
Status
Last Updated
Actions

Status badges:

Ready
Processing
Failed

Add:

Latest Insights

Examples of UI categories:

positive trend
negative trend
anomaly
business observation

Insights MUST eventually originate from actual analytics.

==================================================
9. DATASET PAGE
==================================================

Dataset header example:

sales_2026.xlsx

12,482 rows
17 columns
2.4 MB

Status: Ready

Actions:

Share
Export
Create Version

Tabs:

Overview
Profile
Cleaning
Explore
Analytics
Versions

Build the dataset page like a professional data workspace rather than
a basic table viewer.

==================================================
10. DATA PROFILING UI
==================================================

Create a column explorer on the left.

Example:

order_id
date
customer
product
category
region
quantity
price
revenue
profit

Show missing percentage beside relevant columns.

When selecting a column, show:

Column name
Detected type

Statistics

Min
Max
Mean
Median
Standard deviation
Unique count
Missing count

Visualization:

Histogram
Distribution
Category frequency

Data preview should remain visible where screen space permits.

==================================================
11. CLEANING STUDIO
==================================================

Cleaning is one of HiData's flagship interfaces.

Use a structured workspace.

Header:

Data Cleaning Studio

Progress:

Profile
→ Clean
→ Review
→ Save

Layout:

LEFT
Data Quality

CENTER
Cleaning Operations

RIGHT
Data Preview / Selected Operations

Quality panel:

Quality Score

82 / 100

Example issue categories:

Missing Values
Duplicates
Invalid Values
Type Conflicts
Outliers

Never hardcode 82 in production.
Use actual profiling results.

Cleaning operations:

Remove duplicates

Fill missing values:
Mean
Median
Mode
Custom

Trim whitespace
Normalize text
Convert datatype
Normalize dates
Remove rows
Remove columns

Each operation should show:

description
estimated affected rows
configuration
enable/disable state

Show before/after preview.

Critical message:

"The cleaned version will create a new dataset version.
The original file remains unchanged."

Primary CTA:

Apply Operations

==================================================
12. DATA EXPLORER
==================================================

Build an analytical workspace.

Include:

dataset/version selector

Visual Query Builder

SELECT
FILTER
GROUP BY
AGGREGATION
SORT

Results area:

high-performance table

Add tabs:

Builder
SQL

SQL editor should feel like a real development tool.

Include:

Run Query
Execution Time
Returned Rows
Save Query

Never sacrifice SQL security for UI convenience.

==================================================
13. ANALYTICS
==================================================

Create an Analytics workspace containing:

Descriptive Statistics

Distribution

Correlation

Outliers

Relationships

Time Series

Use cards only where they improve comprehension.

Support:

histograms
box plots
scatter plots
correlation heatmaps
time-series charts

Always display:

dataset version
columns analyzed
sample size where relevant
methodology access

==================================================
14. DASHBOARD BUILDER
==================================================

Dashboard page should resemble a professional BI tool.

Header:

Dashboard name

Filters:

Date
Region
Category
Customer

Actions:

Edit
Share
Export

Support widgets:

KPI
Line Chart
Bar Chart
Area Chart
Donut Chart
Scatter Plot
Histogram
Table

Edit mode:

drag
resize
configure
delete
duplicate

View mode should remove editing clutter.

==================================================
15. AI DATA ANALYST
==================================================

The AI Analyst should feel like a hybrid of:

Chat interface
Data notebook
BI assistant

Do NOT create a generic ChatGPT clone.

Header:

AI Data Analyst

Dataset selector:

Analyzing:
sales_2026.xlsx
Version 3

Example user question:

"Which region performed worst this quarter?"

Response design:

------------------------------------------------

South performed worst this quarter.

Revenue:
184,230 DT

Change:
↓ 13.7%

Primary contributor:
Electronics

------------------------------------------------

Then render an evidence visualization.

Example:

Revenue by Region

North   ███████████████  533K
East    ████████████     412K
West    ██████████       368K
South   █████            184K

Beside/below:

KEY DETAILS

South region decline       -13.7%
Electronics contribution     61%
Affected customers            12

Actions:

Show calculation
Show query
Create chart
Add to dashboard

Provide suggested follow-up questions.

Examples:

"Which products caused the decline?"

"Compare South with North."

"Show the monthly trend."

The interface must visually separate:

AI explanation
verified numerical result
query/calculation
visualization

==================================================
16. INSIGHTS CENTER
==================================================

Create an Insights feed.

Categories:

Growth
Decline
Anomaly
Trend
Concentration
Correlation
Forecast

Each insight should contain:

severity
title
short explanation
timestamp
dataset
confidence/method when relevant

Example:

Revenue drop detected

Revenue decreased 23.7% in the South region.

High importance

[Investigate]

==================================================
17. REPORTS
==================================================

Reports page:

Report templates

Executive Summary
Sales Analysis
Customer Analysis
Data Quality
Custom Report

Report history:

Name
Dataset
Created
Created By
Status
Format
Actions

Provide:

Generate
Preview
Download

==================================================
18. EMPTY STATES
==================================================

Empty states must be intentionally designed.

Example:

No datasets yet

Upload your first dataset to start exploring,
cleaning and analyzing your data.

[Upload Dataset]

Do NOT show fake charts when no data exists.

==================================================
19. LOADING STATES
==================================================

Never show a blank page while processing.

Use:

skeletons
progress bars
processing states

Example:

Analyzing dataset...

Profiling columns
████████░░ 78%

12,482 rows processed

For background jobs, users should be able to leave the page.

==================================================
20. ERROR STATES
==================================================

Design useful errors.

Bad:

"Something went wrong."

Better:

"We couldn't process this dataset."

Reason:
Column 'revenue' contains mixed numeric and text values.

Possible action:

Review column
Retry
Return to dataset

Do not expose internal stack traces.

==================================================
21. MICRO-INTERACTIONS
==================================================

Use subtle transitions.

Approximately:

150–250ms.

Good uses:

sidebar states
dropdowns
tooltips
dialogs
chart hover
button feedback
panel expansion

Avoid animations that slow analytical workflows.

==================================================
22. RESPONSIVE DESIGN
==================================================

Desktop is the primary analytical experience.

Also support tablet and mobile.

Desktop:
full sidebar + multi-column dashboards.

Tablet:
collapsible sidebar.

Mobile:
navigation drawer
stacked cards
responsive tables
simplified charts

Never simply shrink the desktop interface.

==================================================
23. COMPONENT ARCHITECTURE
==================================================

Create reusable primitives such as:

AppShell
Sidebar
Topbar
PageHeader

MetricCard
StatusBadge
EmptyState
ErrorState
LoadingState

DataTable
DataPreview
ColumnExplorer
QualityScore

ChartCard
ChartToolbar

InsightCard

DatasetSelector
VersionSelector

QueryBuilder
SqlEditor

AIMessage
AIResult
EvidencePanel

DashboardGrid
DashboardWidget

ConfirmDialog

Do not create giant page components.

==================================================
24. VISUAL QUALITY REQUIREMENT
==================================================

Every page must look intentionally designed.

Before considering a page finished, verify:

Is hierarchy obvious?

Is the primary action obvious?

Can the user understand the page in five seconds?

Are related elements grouped?

Are numbers easy to compare?

Are loading/empty/error states implemented?

Is spacing consistent?

Are colors semantic?

Does the interface remain usable with large datasets?

Is the UI accessible?

Does it feel like ONE product rather than unrelated pages?

==================================================
25. IMPLEMENTATION RULE
==================================================

Apply this design system progressively.

DO NOT rewrite the entire application in one operation.

For each HiData implementation phase:

1. Inspect existing components.
2. Reuse the design system.
3. Add missing reusable primitives.
4. Implement the page.
5. Connect real APIs when available.
6. Use typed development fixtures only when backend functionality does
   not exist yet.
7. Clearly isolate fixtures so they can be removed later.
8. Implement loading states.
9. Implement empty states.
10. Implement errors.
11. Verify responsive behavior.
12. Verify accessibility.
13. Run lint.
14. Run typecheck.
15. Run tests.

Do not modify backend architecture solely for visual purposes.

==================================================
26. IMPORTANT

The supplied HiData UI references define the VISUAL DIRECTION:

dark professional sidebar
light analytical workspace
compact KPI cards
high-quality charts
structured data tables
blue/violet primary accents
subtle semantic colors
professional typography
AI insights integrated into analytics

Use them as inspiration.

Do NOT attempt a literal pixel-by-pixel recreation.

Improve usability where necessary.

The final product must feel like a real premium analytics SaaS capable
of being shown to recruiters, engineers and potential customers.