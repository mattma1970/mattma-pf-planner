# Product Requirements Document: Retirement Financial Planner

**Version:** 0.2 (Draft)  
**Last Updated:** 2026-01-27  
**Status:** In Development

---

## 1. Vision & Purpose

A web application enabling Australian users to make informed predictions about their retirement finances. The app allows users to:

- Forecast savings and investment requirements leading to retirement
- Model their ability to fund retirement lifestyle
- Perform scenario analysis to stress-test predictions against market downturns, unexpected expenses, changing CPI, and tax rule changes

### Target Users

| User Type | Description |
|-----------|-------------|
| **Configurator** | Person with tax/accounting knowledge who sets up tax rules, superannuation regulations, and system defaults |
| **End User** | Regular person who inputs their financial situation and views forecasts to plan savings and spending |

---

## 2. Core Concepts

### 2.1 Forecast Periods (Epochs)

The system models financial life as a series of **configurable forecast periods**. Each period:
- Has defined start/end conditions (age, date, or event-triggered)
- Contains the same forecasting capabilities (income, assets, expenditure, tax, CPI, investment growth, pension rules)
- Outputs become inputs to the next period

**Typical Configuration:**
1. **Accumulation Phase:** Now → Retirement Date
2. **Early Retirement:** Retirement Date → Preservation Age (superannuation access)
3. **Drawdown Phase:** Preservation Age → Age 99

Users can add/remove/modify periods as needed.

### 2.2 Multi-Person Support

- Multiple individuals can be configured (e.g., a couple)
- Each person has independent forecasts and inputs
- UI displays both individual and combined positions
- Assets/income can be merged at configurable points (e.g., retirement)

### 2.3 Rule Engine (Tax & Regulations)

Rather than hardcoding complex rules (especially superannuation), the system uses a **configurable rule engine**:

- Rules are defined with conditions, thresholds, and outcomes
- Example: Concessional contribution caps, non-concessional limits, excess contribution penalties
- Configurators set up rules; end users see the effects

### 2.4 Configurable Accounts (Line Items)

Rather than hardcoding specific income sources, assets, or liabilities, the system uses **configurable accounts**:

| Account Type | Description | Examples |
|--------------|-------------|----------|
| **Income** | Regular inflows | Salary, business income, rental income, dividends |
| **Expense** | Regular outflows | Living expenses, insurance, subscriptions |
| **Asset** | Stores of value | House, cash savings, shares, superannuation, vehicles |
| **Liability** | Debts | Mortgage, car loan, credit card, HECS |

**Account Properties:**
- Name (user-defined)
- Type (income/expense/asset/liability)
- Owner (which person, or joint)
- Growth/interest rate + balance method (can reference assumptions)
- Tax treatment (how it interacts with tax rules)
- Epoch behavior (carries forward, liquidates, transfers, sells with CGT)
- Auto top-up (for assets: automatically transfer from another account when balance falls below threshold)

**Asset Sub-Types (for Super/Retirement accounts):**
| Sub-Type | Description |
|----------|-------------|
| `generic` | Standard asset (shares, property, cash) |
| `superannuation` | Superannuation in accumulation phase |
| `allocatedPension` | Account-based pension (pension phase) |

*Note: Allocated pension accounts are subject to Australian minimum drawdown requirements based on the account owner's age. See [TAX_DESIGN.md](TAX_DESIGN.md) for details.*

**Expense-Specific Features:**

| Feature | Description | Use Case |
|---------|-------------|----------|
| **Balance-based calculation** | Expense = X% of another account's balance | Property maintenance at 0.5% of house value |
| **Periodic occurrence** | Expense occurs every X years | Vehicle replacement every 7 years |

*Balance-based expenses* automatically recalculate each year based on the reference account's current balance. This is ideal for costs that scale with asset values (insurance, maintenance, running costs).

*Periodic expenses* only incur in years matching the interval (e.g., every 5 years starting from the account's start year). This models infrequent but predictable costs without creating separate events.

Both features can be combined: "Roof replacement = 5% of house value, every 15 years".

This allows:
- A simple user to configure: "Salary", "House", "Super", "Living Costs"
- A complex user to configure: Multiple income streams, investment accounts, rental properties with scaled maintenance costs, periodic vehicle replacements, etc.

### 2.5 Year-Level Visibility (Spreadsheet View)

**Core Principle:** The UI displays forecasts in a **spreadsheet-style layout** with horizontal scrolling.

**Layout Structure:**
- **Rows:** Accounts and calculated items (income, expenses, assets, liabilities, totals)
- **Columns:** Years (horizontally scrolling)
- **Sticky left column:** Account/item names remain fixed during horizontal scroll
- **Single unified view:** All account types visible together (no separate tabs)
- **Closing balances:** Asset and liability values represent **end-of-year (closing) balances** after all transactions for that year

**Benefits:**
- Users can trace exactly what happens each year across all accounts
- Familiar spreadsheet metaphor from accounting software
- Easy to scan across years for a single account, or down a year for full position
- Enables year-level overrides in future phases

**UI Structure:**
```
┌─────────────────────┬─────────┬─────────┬─────────┬─────────┬─────────┐
│ Account             │ 2026    │ 2027    │ 2028    │ 2029    │ ...→    │
│ (sticky)            │ Age 45  │ Age 46  │ Age 47  │ Age 48  │         │
├─────────────────────┼─────────┼─────────┼─────────┼─────────┼─────────┤
│ ▸ INCOME            │         │         │         │         │         │
│   Salary            │ 120,000 │ 123,600 │ 127,308 │ 131,127 │         │
│   Rental Income     │  30,000 │  30,900 │  31,827 │  32,782 │         │
├─────────────────────┼─────────┼─────────┼─────────┼─────────┼─────────┤
│ ▸ EXPENSES          │         │         │         │         │         │
│   Living Costs      │  60,000 │  61,800 │  63,654 │  65,564 │         │
│   Insurance         │   5,000 │   5,150 │   5,305 │   5,464 │         │
├─────────────────────┼─────────┼─────────┼─────────┼─────────┼─────────┤
│ ▸ ASSETS            │         │         │         │         │         │
│   House             │ 800,000 │ 840,000 │ 882,000 │ 926,100 │         │
│   Super             │ 200,000 │ 245,000 │ 294,250 │ 348,013 │         │
│   Cash              │  50,000 │  85,000 │ 122,481 │ 162,526 │         │
├─────────────────────┼─────────┼─────────┼─────────┼─────────┼─────────┤
│ ▸ LIABILITIES       │         │         │         │         │         │
│   Mortgage          │ 400,000 │ 375,000 │ 350,000 │ 325,000 │         │
├─────────────────────┼─────────┼─────────┼─────────┼─────────┼─────────┤
│ ▸ TAX               │         │         │         │         │         │
│   Income Tax        │  32,000 │  33,500 │  35,100 │  36,800 │         │
│   ─ Paid from: Cash │         │         │         │         │         │
├─────────────────────┼─────────┼─────────┼─────────┼─────────┼─────────┤
│ ═ CALCULATED        │         │         │         │         │         │
│   Total Income      │ 150,000 │ 154,500 │ 159,135 │ 163,909 │         │
│   Total Expenses    │  65,000 │  66,950 │  68,959 │  71,028 │         │
│   Total Tax         │  32,000 │  33,500 │  35,100 │  36,800 │         │
│   Net Worth         │ 650,000 │ 795,000 │ 948,731 │1,111,639│         │
└─────────────────────┴─────────┴─────────┴─────────┴─────────┴─────────┘
```

### 2.6 Tax Section

The **Tax section** appears below Liabilities and provides full transparency into tax calculations.

**Purpose:**
- Every tax-triggering event (income, asset sale, etc.) creates a row in this section
- Tax obligations are grouped by the account that funds them
- This is a **reporting section** - actual money movement is handled by the funding account configuration

**Key Principles:**
1. **Every taxable account/event must have a funding account** (required field)
2. **Default tax funding account** can be set in Settings (typically a bank account)
3. **Tax events are automatically generated** from:
   - Income accounts (annual income tax)
   - Asset sales (`endBehavior: 'sell'`) triggering CGT
   - Future: Super contributions, dividends, etc.

**Tax Row Types:**
- `Income Tax` - from assessable income accounts
- `Capital Gains Tax` - from asset sales (future phase)
- `Super Contribution Tax` - excess contributions (future phase)

**See also:** [TAX_DESIGN.md](TAX_DESIGN.md) for detailed tax system architecture.

**Expandable Rows:** Clicking ▸ on an account row expands to show the assumptions driving that account (growth rate, CPI linkage, etc.)

**Epoch Indicators:** Visual styling (background color or divider) marks epoch transitions (e.g., "Retirement starts here").

### 2.7 Year-Level Overrides & Events

The system supports fine-grained control via three mechanisms:

#### Assumption Profiles (for CPI, growth rates, tax rates, etc.)

Each assumption has:
- **Base value:** Default for the entire forecast
- **Year overrides:** Sparse table of year → value for exceptions

```
CPI Assumption:
  Base: 3.0%
  Overrides:
    2025-2030: 3.5%
    2031: 5.0%
    2032: 4.5%
    2033+: (reverts to base 3.0%)
```

**Profile Formula Types:**
- **Fixed value:** `3.5%` - constant rate
- **CPI-linked:** `CPI + 1%` - follows CPI assumption plus offset
- **Reducing:** `-0.5% per year` - decreases over time (e.g., risk reduction)
- **Increasing:** `+0.5% per year` - increases over time

**UX:** Click an assumption to open a profile editor. Can enter ranges ("2025-2030") or individual years. Formulas configured in settings, not cell-by-cell in spreadsheet.

#### Account Lifecycle (start/end years)

Each account can have:
- **Start year:** When the account becomes active (optional)
- **End year:** When the account stops (optional)
- **End behavior:** What happens at end:
  - Zero out (income stops)
  - Transfer to another account (sell house → cash)
  - Remain at final value (property held indefinitely)

```
Salary Account:
  Start: 2020
  End: 2035
  End behavior: Zero (retirement)
  
House Asset:
  End: 2040
  End behavior: Transfer to "Cash" ($1,200,000)
  
Business Income Account:
  Start: 2027
  End: (none - continues)
```

**UX:** Account properties panel with optional start/end fields and transfer destination picker.

#### Events (One-Time Items)

For non-recurring items that don't fit the account model:
- **Year:** When it occurs
- **Type:** Income, expense, asset change, liability change
- **Amount:** Value
- **Description:** User note

```
Events:
  - 2027: Expense "Business Startup" -$15,000
  - 2030: Asset "Inheritance" +$50,000
  - 2035: Asset "Sell Investment Property" +$600,000
```

**UX:** 
- Event values are **merged into the relevant account rows** (e.g., inheritance adds to cash in that year)
- An **Events Summary section** at the bottom of the spreadsheet shows:
  - Event name and year
  - Affected account(s) and amounts
  - Does NOT show cascading effects (e.g., shows "House: +$1M" but not "Cash: +$1M" from the transfer)
- This gives at-a-glance visibility of one-time items without cluttering the main view

### 2.8 Scenarios

**Scenarios** are a core feature enabling users to answer "what if" questions about their financial future. Each scenario represents an alternative set of assumptions, accounts, or events that can be compared against the base case.

#### Why Scenarios Matter

Users need to explore questions like:
- "What if there's a market downturn and super returns -1% for 3 years?"
- "What if I buy an investment property for $1M in 2027?"
- "What if I retire in 2027 instead of 2030?"
- "What if I skip the downsizer contribution and keep it in the bank?"
- "How much more would I need to spend $130k/year in retirement?"
- "What if I sell my investment property at a $100k loss?"

#### Scenario Structure

A scenario is a **delta-based overlay** on the base case, containing only the differences:

| Component | Description |
|-----------|-------------|
| **Metadata** | Name (required), description (optional) |
| **Assumption Overrides** | Changes to CPI, growth rates, etc. for specific year ranges |
| **Account Overrides** | Modifications to existing accounts (return rate, interest rate, growth profile) only. Scenarios operate on the base case plan: any account a scenario needs must already exist in the base plan (create it there first, then build scenarios on top). |
| **Event Overrides** | New events, modified events, or removed events |

**Delta-based approach benefits:**
- Storage efficient (only differences stored)
- Clear visibility of what's different
- Easy to see impact of specific changes
- Base case updates automatically flow through (unless overridden)

#### Scenario Comparison

Users can compare up to 5 scenarios simultaneously:

**Net Worth Chart (Primary Visualization):**
- Multiple scenario lines overlaid on single chart
- Base case shown as solid line, alternatives as dashed
- Distinct colors with legend showing name + description
- Toggle individual scenarios on/off
- Hover shows values for all scenarios at that year

**Summary Metrics Table:**
| Metric | Base Case | Scenario A | Scenario B | Δ from Base |
|--------|-----------|------------|------------|-------------|
| Final Net Worth | $2.1M | $1.8M | $2.4M | -$300k / +$300k |
| Year Depleted | N/A | 2048 | N/A | — |
| Peak Net Worth | $2.5M (2042) | $2.2M (2040) | $2.8M (2043) | — |
| Min Net Worth | $150k (2035) | -$50k (2038) | $200k (2035) | — |

**Additional Visualizations (Future):**
- Income vs Expenses comparison across scenarios
- Cash flow waterfall for specific years
- Asset allocation over time

#### Monte Carlo Simulation (Future Enhancement)

Instead of single-point projections, Monte Carlo provides probability distributions:

- Run N simulations (default 1000) with randomized assumptions
- Display percentile bands (10th, 25th, 50th, 75th, 90th)
- Configure which assumptions vary and by how much
- Show "probability of success" (e.g., "85% chance of not running out")

```
Net Worth Projection with Monte Carlo Bands:

        ^
   $3M  |                    ╭──────── 90th percentile
        |                ╭───╯
   $2M  |            ╭───╯    ╭────── 50th (median)
        |        ╭───╯    ╭───╯
   $1M  |    ╭───╯    ╭───╯
        | ───╯    ╭───╯
    $0  |─────────╯──────────────────── 10th percentile
        +────────────────────────────→
         2026    2036    2046    2056
```

#### AI-Assisted Scenario Creation (Future)

In future phases, a conversational AI will help users create scenarios:

**User:** "What if I bought an investment property for $1M in 2027?"

**AI:** Creates scenario with:
- New asset: Investment Property, $1M, 5% growth
- New income: Rental Income, $52k/year (5% yield), CPI-indexed
- New expense: Property Costs, 0.5% of value
- Suggested: Deposit source (which account funds purchase?)

**User:** "What if the market crashes in 2030?"

**AI:** Creates scenario with:
- Override: Super growth -15% in 2030
- Override: Share growth -20% in 2030
- Suggested: Recovery assumptions for 2031+

#### UX Flow

1. **Scenario List:** Sidebar or dropdown showing all saved scenarios
2. **Create Scenario:** Modal to name and optionally describe
3. **Edit Scenario:** Same UI as base case, but changes stored as overrides
4. **Compare View:** Dedicated page with chart + summary table
5. **Promote to Base:** Action to make a scenario the new base case

---

## 3. Staged Delivery Plan

See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for the detailed phased delivery plan.

---

## 4. Key Assumptions Display Requirements

The app must make assumptions **visible and transparent**:

1. **Assumptions Panel:** Always-visible summary of current assumptions
2. **Inline Indicators:** Show where assumptions affect calculations
3. **Assumption Sources:** Mark as "system default", "user override", or "scenario"
4. **Year-by-Year View:** Expandable to see assumption values per year

---

## 5. Open Questions

- [ ] What specific superannuation rules should be in scope for Phase 4?
- [ ] Should we support importing data from other financial tools?
- [ ] What level of precision is needed? (nearest dollar vs. thousands)
- [ ] How should we handle legislative changes to tax/super rules?
- [ ] Do we need user authentication, or is this single-device/local?
- [ ] Should scenarios be shareable between users?

---

## 6. Success Metrics

| Metric | Target |
|--------|--------|
| Forecast accuracy | Within 5% of actual (for backtesting) |
| Time to first forecast | < 10 minutes for basic setup |
| Scenario comparison | < 30 seconds to switch and compare |
| Assumption transparency | 100% of calculations traceable to inputs |

---

## 7. Glossary

| Term | Definition |
|------|------------|
| **Epoch** | A forecast period with defined start/end and consistent rules |
| **Preservation Age** | Age at which superannuation can be accessed (55-60 depending on birth year) |
| **Concessional Contributions** | Pre-tax super contributions (employer + salary sacrifice) |
| **Non-Concessional Contributions** | After-tax super contributions |
| **CPI** | Consumer Price Index - inflation measure |
| **SAPTO** | Seniors and Pensioners Tax Offset |

---

## Next Steps

1. Review and refine this PRD
2. Create architecture document
3. Define tech stack
4. Write detailed user stories for Phase 1
5. Create UI wireframes for Phase 1
