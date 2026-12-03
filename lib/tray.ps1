param([Parameter(Mandatory = $true)][string]$Url)
# The brain's tray icon on Windows, started by the daemon (lib/tray.mjs). The daemon writes its state as JSON lines
# on stdin; the menu calls its API. Stdin closing means the daemon stopped: the icon goes with it.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

# The viewer's logo: Tabler's "brain" outline (24 units, MIT) on a rounded square, its SVG arcs as GDI+ arcs.
function New-BrainIcon([string]$from, [string]$to) {
  $size = 64
  $bitmap = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bitmap)
  $g.SmoothingMode = 'AntiAlias'
  $square = New-Object System.Drawing.Drawing2D.GraphicsPath
  $r = 28
  $square.AddArc(0, 0, $r, $r, 180, 90)
  $square.AddArc($size - $r - 1, 0, $r, $r, 270, 90)
  $square.AddArc($size - $r - 1, $size - $r - 1, $r, $r, 0, 90)
  $square.AddArc(0, $size - $r - 1, $r, $r, 90, 90)
  $square.CloseFigure()
  $fill = New-Object System.Drawing.Drawing2D.LinearGradientBrush (New-Object System.Drawing.Point 0, 0), (New-Object System.Drawing.Point $size, $size),
    ([System.Drawing.ColorTranslator]::FromHtml($from)), ([System.Drawing.ColorTranslator]::FromHtml($to))
  $g.FillPath($fill, $square)

  $brain = New-Object System.Drawing.Drawing2D.GraphicsPath
  $arc = { param($cx, $cy, $start, $sweep) $brain.AddArc([single]($cx - 3.5), [single]($cy - 3.5), 7, 7, $start, $sweep) }
  $brain.StartFigure(); & $arc 15.5 16.5 270 -90; & $arc 15.5 17.5 180 -180; $brain.AddLine(19, 17.5, 19, 15.7)
  $brain.StartFigure(); & $arc 8.5 16.5 270 90; & $arc 8.5 17.5 0 180; $brain.AddLine(5, 17.5, 5, 15.7)
  $brain.StartFigure(); & $arc 17.5 12.5 90 -180; $brain.AddLine(17.5, 9, 17, 9)
  $brain.StartFigure(); $brain.AddLine(19, 9.3, 19, 6.5); & $arc 15.5 6.5 0 -180
  $brain.StartFigure(); & $arc 6.5 12.5 90 180; $brain.AddLine(6.5, 9, 7, 9)
  $brain.StartFigure(); $brain.AddLine(5, 9.3, 5, 6.5); & $arc 8.5 6.5 180 180; $brain.AddLine(12, 6.5, 12, 16.5)
  $g.TranslateTransform(8, 8)
  $g.ScaleTransform(2, 2)
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), 2.2
  $pen.StartCap = 'Round'
  $pen.EndCap = 'Round'
  $pen.LineJoin = 'Round'
  $g.DrawPath($pen, $brain)
  $g.Dispose()
  [System.Drawing.Icon]::FromHandle($bitmap.GetHicon())
}
$icons = @{ idle = New-BrainIcon '#4f63e6' '#ae3ec9'; busy = New-BrainIcon '#f59f00' '#e8590c'; error = New-BrainIcon '#fa5252' '#c92a2a' }

$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = $icons.idle
$tray.Text = 'brain'

function Invoke-Brain([string]$path, [hashtable]$body) {
  try {
    Invoke-RestMethod -Method Post -Uri "$Url$path" -ContentType 'application/json' -Body (ConvertTo-Json $body -Compress) -TimeoutSec 5 | Out-Null
  } catch {
    $tray.ShowBalloonTip(5000, 'brain', $_.Exception.Message, 'Error')
  }
}

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$status = $menu.Items.Add('Starting...')
$status.Enabled = $false
[void]$menu.Items.Add('-')
$open = $menu.Items.Add('Open brain')
$open.Font = New-Object System.Drawing.Font $open.Font, ([System.Drawing.FontStyle]::Bold)
$open.add_Click({ Start-Process $Url })
$jobsEnd = $menu.Items.Add('-')
$stop = $menu.Items.Add('Stop the daemon')
$stop.add_Click({ Invoke-Brain '/api/shutdown' @{} })
$jobItems = @{}

$tray.ContextMenuStrip = $menu
$tray.add_MouseClick({ if ($_.Button -eq 'Left') { Start-Process $Url } })
$tray.add_BalloonTipClicked({ Start-Process $Url })
$tray.Visible = $true

function Update-Tray($message) {
  if ($message.type -eq 'notify') {
    $tray.ShowBalloonTip(8000, $message.title, $message.text, $(if ($message.error) { 'Error' } else { 'Info' }))
    return
  }
  $tray.Icon = $icons[$message.icon]
  $tray.Text = $message.tip
  $status.Text = $message.status
  foreach ($job in $message.jobs) {
    if (-not $jobItems.ContainsKey($job.id)) {
      $item = New-Object System.Windows.Forms.ToolStripMenuItem
      $id = $job.id
      $item.add_Click({ Invoke-Brain '/api/jobs/run' @{ id = $id } }.GetNewClosure())
      $menu.Items.Insert($menu.Items.IndexOf($jobsEnd), $item)
      $jobItems[$job.id] = $item
    }
    $jobItems[$job.id].Text = $(if ($job.running) { "$($job.title): running" } else { "$($job.title) now" })
    $jobItems[$job.id].Enabled = -not $job.running
  }
}

# Console.In reads synchronously even through ReadLineAsync on .NET Framework: a reader on the raw stream does not.
$stdin = New-Object System.IO.StreamReader ([Console]::OpenStandardInput()), ([System.Text.Encoding]::UTF8)
$script:pending = $stdin.ReadLineAsync()
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 250
$timer.add_Tick({
  while ($script:pending.IsCompleted) {
    $line = $script:pending.Result
    if ($null -eq $line) {
      $timer.Stop()
      [System.Windows.Forms.Application]::ExitThread()
      return
    }
    if ($line.Trim()) { Update-Tray ($line | ConvertFrom-Json) }
    $script:pending = $stdin.ReadLineAsync()
  }
})
$timer.Start()
[System.Windows.Forms.Application]::Run()
$tray.Visible = $false
$tray.Dispose()
