package engine

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// What happens to a zip once its files are in place.
const (
	ZipsAsk  = "ask"  // wait for the user to confirm
	ZipsAuto = "auto" // delete it at once; the user confirmed up front
	ZipsKeep = "keep"
)

const (
	MaxDownloads = 8
	MaxUnpacks   = 4
	reserve      = 1 << 30 // always leave 1 GiB free
)

type Options struct {
	Dir  string `json:"dir"`
	Core bool   `json:"core"`
	Apod bool   `json:"apod"`
	// Skip names choices to leave out. Without a list the folder's own record decides, so an update
	// never brings back what the user left out. Files that are already there are not deleted.
	Skip      []string `json:"skip"`
	With      []string `json:"with"`      // extra choices to add
	Downloads int      `json:"downloads"` // files downloaded at the same time
	Unpacks   int      `json:"unpacks"`   // zips unpacked at the same time
	Zips      string   `json:"zips"`
	Replace   bool     `json:"replace"` // also replace files that differ from the release
	Deep      bool     `json:"deep"`    // read every existing file instead of comparing sizes
	// Plan only finds out what the job would change; see Engine.Plan. The job ends as "planned".
	Plan bool `json:"-"`
	// Undo is a folder on the same drive. Files that are replaced or retired are moved there, and
	// every change is listed in its changes.jsonl, so the caller can put everything back.
	Undo string `json:"-"`
}

func (o Options) wants(kind string) bool { return kind == "core" && o.Core || kind == "apod" && o.Apod }

func (o Options) leftOut(rec *Record) []string {
	if o.Skip == nil {
		return rec.Skip
	}
	return o.Skip
}

// Normalize clamps the options to what the engine supports.
func (o Options) Normalize() Options {
	o.Downloads = min(max(o.Downloads, 1), MaxDownloads)
	o.Unpacks = min(max(o.Unpacks, 1), MaxUnpacks)
	if o.Zips != ZipsAuto && o.Zips != ZipsKeep {
		o.Zips = ZipsAsk
	}
	return o
}

// Phases of a part, in order.
const (
	Unchecked   = "unchecked" // the folder has files; not compared yet
	Comparing   = "comparing"
	Queued      = "queued"
	Downloading = "downloading"
	Checking    = "checking" // hashing what an earlier run already downloaded
	Ready       = "ready"    // downloaded, SHA-256 verified
	Unpacking   = "unpacking"
	Installed   = "installed"
	Failed      = "failed"
)

type task struct {
	Part
	phase    string
	done     int64   // bytes downloaded
	progress float64 // 0..1 of checking or unpacking
	zip      string  // "", present, deleting, deleted, yours (the user's own copy, never deleted)
	size     int64   // bytes this part has to download: the zip, or only the files it lacks
	single   bool    // restore single files instead of the whole zip
	own      string  // a zip the user downloaded earlier
	index    []Entry // set by compare
	need     []Entry
	missing  int
	left     bool // the user left out everything in this zip
	restored int
	backup   map[string]bool // files edited by the user that are about to be replaced
	other    []string        // files whose content differs from the release
	err      string
	note     string
	failedIn string
	cancel   context.CancelFunc
}

// PartView is one row of a Snapshot.
type PartView struct {
	Name     string  `json:"name"`
	Kind     string  `json:"kind"`
	Bytes    int64   `json:"bytes"`
	Done     int64   `json:"done"`
	Phase    string  `json:"phase"`
	Progress float64 `json:"progress"`
	Zip      string  `json:"zip"`
	Size     int64   `json:"size"`           // bytes to download for this part
	Single   bool    `json:"single"`         // only single files are restored
	Missing  int     `json:"missing"`        // files the check found missing
	Restored int     `json:"restored"`       // files put in place in this run
	Left     bool    `json:"left,omitempty"` // the user left out everything in this part
	Error    string  `json:"error,omitempty"`
	Note     string  `json:"note,omitempty"`
}

// Snapshot is the whole state of a job at one moment.
type Snapshot struct {
	State     string     `json:"state"` // idle, running, paused, failed, done, planned
	Version   string     `json:"version"`
	Dir       string     `json:"dir"`
	Zips      string     `json:"zips"`
	Downloads int        `json:"downloads"`
	Unpacks   int        `json:"unpacks"`
	Total     int64      `json:"total"`
	Done      int64      `json:"done"`
	Speed     float64    `json:"speed"` // bytes per second
	ETA       int64      `json:"eta"`   // seconds, -1 when unknown
	Free      int64      `json:"free"`
	Blocked   string     `json:"blocked,omitempty"`
	Waiting   int        `json:"waiting"` // unpacked zips waiting for the user's decision
	WaitBytes int64      `json:"waitBytes"`
	Freed     int64      `json:"freed"`
	Checking  int        `json:"checking"` // parts whose existing files are still being compared
	Kept      int        `json:"kept"`     // parts that were already complete
	Restored  int        `json:"restored"` // files put in place in this run
	Other     []string   `json:"other"`    // files that differ from the release and were kept (first 100)
	OtherN    int        `json:"otherCount"`
	Updated   string     `json:"updated,omitempty"` // the version this run updated from
	Backup    string     `json:"backup,omitempty"`  // folder with the user's own versions of replaced files
	Parts     []PartView `json:"parts"`
}

type Engine struct {
	SevenZip string // path of the 7-Zip console program

	mu       sync.Mutex
	opt      Options
	dir      string // program folder; fixed while a job runs, so workers may read it without mu
	rel      *Release
	rec      *Record
	manifest manifest
	tasks    []*task
	skip     []string // folders the user left out
	state    string
	blocked  string
	freed    int64
	updated  string
	changing bool // the folder holds another version than rel, or none is known
	saved    bool // something was put in the backup folder
	free     int64
	unlock   func()
	ctx      context.Context
	stop     context.CancelFunc
	wg       sync.WaitGroup
	meter    meter
}

func New(sevenZip string) *Engine { return &Engine{SevenZip: sevenZip, state: "idle"} }

// Start begins (or resumes) installing rel into o.Dir. It returns at once; watch Snapshot.
func (e *Engine) Start(rel *Release, o Options) error {
	o = o.Normalize()
	if !o.Core && !o.Apod && len(o.With) == 0 {
		return errors.New("choose at least one thing to install")
	}
	f := Inspect(o.Dir, rel, o)
	if f.Problem != "" {
		return errors.New(f.Problem)
	}
	if o.Plan && f.State != "managed" && f.State != "existing" {
		return errors.New("the Studio is not installed in this folder")
	}
	if !o.Core && f.State != "managed" && f.State != "existing" {
		return errors.New("the extras need the Studio; install both")
	}
	if newer(f.Version, rel.Version) {
		return fmt.Errorf("this Studio is already at %s, which is newer than the release found online (%s)", f.Version, rel.Version)
	}
	o.Dir = f.Path

	e.mu.Lock()
	defer e.mu.Unlock()
	if e.state == "running" || e.state == "paused" {
		return errors.New("an installation is already running")
	}
	for _, d := range []string{"zips", "stage"} {
		if err := os.MkdirAll(work(o.Dir, d), 0o755); err != nil {
			return fmt.Errorf("the helper is not allowed to write to this folder; choose another one (%w)", err)
		}
	}
	e.release()
	if err := e.hold(o.Dir); err != nil {
		return err
	}
	// Half-unpacked files of an interrupted run; their zips are still there.
	if err := os.RemoveAll(work(o.Dir, "stage")); err != nil {
		return err
	}
	if err := os.MkdirAll(work(o.Dir, "stage"), 0o755); err != nil {
		return err
	}
	e.opt, e.dir, e.rel, e.rec = o, o.Dir, rel, loadRecord(o.Dir)
	e.updated, e.saved = "", false
	if e.rec.Version != "" && e.rec.Version != rel.Version {
		e.updated = e.rec.Version
	}
	e.changing = f.Version != rel.Version
	if o.Core {
		e.rec.Skip = o.leftOut(e.rec)
	}
	e.skip = rel.skipped(e.rec.Skip)
	e.rec.SkipPaths = e.skip
	e.tasks, e.blocked, e.freed, e.meter = nil, "", 0, meter{}
	e.manifest, _ = loadManifest(o.Dir)
	for _, p := range rel.Parts {
		if !o.wants(p.Kind) {
			continue
		}
		t := &task{Part: p, phase: Queued, size: p.Bytes, done: partialSize(o.Dir, p)}
		if t.done == 0 {
			if t.own = findZip(o.Dir, p); t.own != "" {
				t.done = p.Bytes
			}
		}
		// The check also finds out which parts of a zip were left out.
		if f.State != "new" || p.Kind == "core" && len(e.skip) > 0 {
			t.phase = Unchecked
		}
		e.tasks = append(e.tasks, t)
	}
	for _, p := range rel.extras(o.With) {
		e.tasks = append(e.tasks, &task{Part: p, phase: Unchecked, size: p.Bytes, done: partialSize(o.Dir, p)})
	}
	e.run()
	return nil
}

// hold keeps other copies of the helper out of the folder while this one changes it.
func (e *Engine) hold(dir string) error {
	unlock, err := lockFile(work(dir, "lock"))
	for i := 0; err != nil && i < 5; i++ { // a program that is just being started can hold it for a moment
		time.Sleep(50 * time.Millisecond)
		unlock, err = lockFile(work(dir, "lock"))
	}
	if err != nil {
		return errors.New("the Antariksha Helper is already open for this folder; close its window first, then try again")
	}
	e.unlock = unlock
	return nil
}

func (e *Engine) release() {
	if e.unlock != nil {
		e.unlock()
		e.unlock = nil
	}
}

// releaseIfIdle lets other copies in once the work is over, even while this window stays open.
func (e *Engine) releaseIfIdle() {
	if e.state != "done" && e.state != "planned" {
		return
	}
	for _, t := range e.tasks {
		if t.zip == "deleting" {
			return
		}
	}
	e.release()
}

func (e *Engine) run() {
	e.ctx, e.stop = context.WithCancel(context.Background())
	e.state = "running"
	for _, t := range e.tasks {
		if t.phase == Installed && t.zip == "present" && e.opt.Zips == ZipsAuto && !e.opt.Plan {
			e.deleteZip(t)
		}
	}
	e.schedule()
	go e.watch(e.ctx)
}

// watch re-schedules once a second, so work blocked on disk space continues when space appears.
func (e *Engine) watch(ctx context.Context) {
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			e.mu.Lock()
			if ctx.Err() == nil {
				e.meter.sample(e.downloaded())
				e.schedule()
			}
			e.mu.Unlock()
		}
	}
}

func (e *Engine) downloaded() (n int64) {
	for _, t := range e.tasks {
		if t.phase != Installed || t.restored > 0 {
			n += t.done
		}
	}
	return n
}

// schedule starts whatever the limits allow. Call it with mu held after every change of state.
//
// Downloads, unpacking and deletion are three independent lanes. The download lane waits when
// verified zips pile up faster than they are unpacked, which bounds the disk space in ZipsAuto mode.
func (e *Engine) schedule() {
	if e.state != "running" {
		return
	}
	if free, err := freeSpace(e.dir); err == nil {
		e.free = free
	}
	var comp, unchecked, down, unp, ready, failed, installed int
	claimed := int64(reserve) // space that running work will still use
	for _, t := range e.tasks {
		switch t.phase {
		case Unchecked:
			unchecked++
		case Comparing:
			comp++
		case Downloading, Checking:
			down++
			claimed += t.size - t.done
		case Unpacking:
			unp++
			claimed += int64(float64(t.Bytes) * 1.2 * (1 - t.progress))
		case Ready:
			ready++
		case Failed:
			failed++
		case Installed:
			installed++
		}
	}
	for _, t := range e.tasks {
		if t.phase == Unchecked && comp < 4 {
			comp++
			unchecked--
			e.launch(t, Comparing, e.compare)
		}
	}
	e.blocked = ""
	if e.opt.Plan {
		switch {
		case comp > 0:
		case failed > 0:
			e.halt("failed")
		default:
			e.halt("planned")
			e.releaseIfIdle()
		}
		return
	}
	for _, t := range e.tasks {
		if t.phase != Ready || unp >= e.opt.Unpacks {
			continue
		}
		need := t.Bytes + t.Bytes/5
		if t.file != nil && t.file.Holds == "" {
			need = 0 // only moved
		}
		if e.free < claimed+need {
			e.blocked = "space"
			break
		}
		claimed += need
		unp++
		ready--
		e.launch(t, Unpacking, e.unpack)
	}
	for _, t := range e.tasks {
		if t.phase != Queued || down >= e.opt.Downloads || ready > e.opt.Unpacks {
			continue
		}
		need := t.size - t.done
		if e.free < claimed+need || e.blocked != "" {
			e.blocked = "space"
			break
		}
		claimed += need
		down++
		e.launch(t, Downloading, e.download)
	}
	if comp+down+unp > 0 {
		return
	}
	switch {
	case installed == len(e.tasks):
		e.finish()
	case failed > 0 && e.blocked == "" && failed+installed == len(e.tasks):
		e.halt("failed")
	}
}

func (e *Engine) launch(t *task, phase string, work func(context.Context, *task) error) {
	ctx, cancel := context.WithCancel(e.ctx)
	t.phase, t.progress, t.err, t.cancel = phase, 0, "", cancel
	e.wg.Add(1)
	go func() {
		defer e.wg.Done()
		err := work(ctx, t)
		cancelled := ctx.Err() != nil
		cancel()
		e.mu.Lock()
		defer e.mu.Unlock()
		t.note = ""
		switch {
		case err == nil && phase == Comparing:
			if t.phase = Queued; len(t.need) == 0 {
				t.phase = Installed
				if _, err := os.Stat(e.zipPath(t)); err == nil && t.own == "" && t.file == nil {
					t.zip = "present" // left from an earlier run
				}
				if t.zip == "present" && e.opt.Zips == ZipsAuto && !e.opt.Plan {
					e.deleteZip(t)
				}
			}
		case err == nil && phase == Downloading && !t.single:
			t.phase, t.done, t.zip = Ready, t.Bytes, "present"
			if t.own != "" {
				t.zip = "yours"
			}
		case err == nil:
			t.done = t.size
			t.phase = Installed
			if t.zip == "present" && e.opt.Zips == ZipsAuto {
				e.deleteZip(t)
			}
		case cancelled: // paused, or fewer lanes were asked for: go back one step
			t.phase = map[string]string{Comparing: Unchecked, Downloading: Queued, Unpacking: Ready}[phase]
		default:
			t.phase, t.failedIn, t.err = Failed, phase, err.Error()
		}
		e.schedule()
	}()
}

func (e *Engine) halt(state string) {
	e.state = state
	e.stop()
	e.meter = meter{}
}

func (e *Engine) finish() {
	e.retire()
	_ = e.patchManifest() // without it the Studio still works; its file check lists the changed files
	e.rec.Version = e.rel.Version
	current := map[string]bool{}
	for _, p := range e.rel.Parts {
		current[p.SHA256] = true
	}
	for sum := range e.rec.Parts {
		if !current[sum] {
			delete(e.rec.Parts, sum) // from an older release
		}
	}
	_ = e.rec.save(e.dir)
	_ = os.RemoveAll(work(e.dir, "stage"))
	if left, err := filepath.Glob(work(e.dir, "zips", "file-*.part")); err == nil { // see fetchBig
		for _, f := range left {
			_ = os.Remove(f)
		}
	}
	_ = os.Remove(work(e.dir, "zips")) // only succeeds when it is empty
	e.halt("done")
	e.releaseIfIdle()
}

// Pause stops all transfers and unpacking; nothing verified is lost.
func (e *Engine) Pause() {
	e.mu.Lock()
	if e.state == "running" {
		e.halt("paused")
	}
	e.mu.Unlock()
	e.wg.Wait()
}

// Resume continues after Pause, and retries failed parts.
func (e *Engine) Resume() {
	e.wg.Wait()
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.state != "paused" && e.state != "failed" {
		if e.state == "running" { // retry failures while the rest goes on
			e.requeueFailed()
			e.schedule()
		}
		return
	}
	e.requeueFailed()
	e.run()
}

func (e *Engine) requeueFailed() {
	for _, t := range e.tasks {
		if t.phase == Failed {
			t.phase, t.err = Queued, ""
			if t.failedIn == Comparing {
				t.phase = Unchecked
			}
			if t.failedIn == Unpacking && t.zip != "" {
				t.phase = Ready
			}
			if t.phase == Queued && t.single {
				t.done = 0
			} else if t.phase == Queued {
				t.done = partialSize(e.dir, t.Part)
			}
		}
	}
}

// Close pauses the job and releases the folder, so another run can take over.
func (e *Engine) Close() {
	e.Pause()
	e.mu.Lock()
	defer e.mu.Unlock()
	e.release()
	e.state, e.tasks = "idle", nil
}

// Tune changes the number of lanes while the job runs. Extra downloads go back to the queue
// and keep what they have.
func (e *Engine) Tune(downloads, unpacks int) {
	e.mu.Lock()
	defer e.mu.Unlock()
	o := e.opt
	o.Downloads, o.Unpacks = downloads, unpacks
	e.opt = o.Normalize()
	active := 0
	for _, t := range e.tasks {
		if t.phase == Downloading || t.phase == Checking {
			if active++; active > e.opt.Downloads {
				t.cancel()
			}
		}
	}
	e.schedule()
}

// SetZips records the user's decision about the zips. ZipsAuto also deletes the ones that are waiting.
func (e *Engine) SetZips(mode string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	o := e.opt
	o.Zips = mode
	e.opt = o.Normalize()
	if e.opt.Zips == ZipsAuto {
		e.deleteWaiting()
	}
}

// DeleteZips deletes the zips that are unpacked now, without deciding about later ones.
func (e *Engine) DeleteZips() {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.deleteWaiting()
}

func (e *Engine) deleteWaiting() {
	var held error
	if e.state == "done" && e.unlock == nil {
		held = e.hold(e.dir) // another copy may be reading these zips by now
		defer e.releaseIfIdle()
	}
	for _, t := range e.tasks {
		if t.phase == Installed && t.zip == "present" {
			if held != nil {
				t.note = "The zip was kept: " + held.Error()
				continue
			}
			e.deleteZip(t)
		}
	}
}

// deleteZip only ever sees parts whose files are verified and in place. It runs beside the other lanes.
func (e *Engine) deleteZip(t *task) {
	t.zip = "deleting"
	path := e.zipPath(t)
	e.wg.Add(1)
	go func() {
		defer e.wg.Done()
		err := os.Remove(path)
		e.mu.Lock()
		defer e.mu.Unlock()
		defer e.releaseIfIdle()
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			t.zip, t.note = "present", "The zip could not be deleted: "+err.Error()
			return
		}
		t.zip = "deleted"
		e.freed += t.Bytes
		if e.state == "done" {
			_ = os.Remove(filepath.Dir(path)) // only succeeds once the folder is empty
		}
	}()
}

func (e *Engine) zipPath(t *task) string {
	if t.own != "" {
		return t.own
	}
	return work(e.dir, "zips", t.Name)
}

// ZipFolder is where the zips are, for a "show me" button.
func (e *Engine) ZipFolder() string { e.mu.Lock(); defer e.mu.Unlock(); return work(e.dir, "zips") }

// Dir is the program folder of the current job.
func (e *Engine) Dir() string { e.mu.Lock(); defer e.mu.Unlock(); return e.dir }

func (e *Engine) Snapshot() Snapshot {
	e.mu.Lock()
	defer e.mu.Unlock()
	s := Snapshot{State: e.state, Dir: e.dir, Zips: e.opt.Zips, Downloads: e.opt.Downloads, Unpacks: e.opt.Unpacks,
		Free: e.free, Blocked: e.blocked, Freed: e.freed, ETA: -1, Other: []string{}, Parts: []PartView{}}
	if e.rel != nil {
		s.Version = e.rel.Version
	}
	for _, t := range e.tasks {
		switch {
		case t.phase == Unchecked || t.phase == Comparing:
			s.Checking++
		case t.phase == Installed && t.left:
		case t.phase == Installed && t.restored == 0 && t.index != nil && len(t.need) == 0:
			s.Kept++
		default:
			s.Total += t.size
			s.Done += t.done
		}
		if t.phase == Installed && t.zip == "present" {
			s.Waiting++
			s.WaitBytes += t.Bytes
		}
		s.Restored += t.restored
		s.OtherN += len(t.other)
		s.Other = append(s.Other, t.other[:min(len(t.other), 100-len(s.Other))]...)
		s.Parts = append(s.Parts, PartView{Name: t.Name, Kind: t.Kind, Bytes: t.Bytes, Size: t.size, Done: t.done, Phase: t.phase,
			Progress: t.progress, Zip: t.zip, Single: t.single, Missing: t.missing, Restored: t.restored, Left: t.left, Error: t.err, Note: t.note})
	}
	s.Updated = e.updated
	if e.saved {
		s.Backup = e.backupDir()
	}
	if e.state == "running" {
		s.Speed = e.meter.speed()
		if s.Speed > 1000 {
			s.ETA = int64(float64(s.Total-s.Done) / s.Speed)
		}
	}
	return s
}

// meter averages the download speed over the last ten seconds.
type meter struct {
	at []time.Time
	n  []int64
}

func (m *meter) sample(n int64) {
	if k := len(m.n); k > 0 && n < m.n[k-1] { // a damaged part was thrown away
		*m = meter{}
	}
	m.at, m.n = append(m.at, time.Now()), append(m.n, n)
	if len(m.n) > 11 {
		m.at, m.n = m.at[1:], m.n[1:]
	}
}

func (m *meter) speed() float64 {
	k := len(m.n)
	if k < 2 {
		return 0
	}
	return float64(m.n[k-1]-m.n[0]) / m.at[k-1].Sub(m.at[0]).Seconds()
}
