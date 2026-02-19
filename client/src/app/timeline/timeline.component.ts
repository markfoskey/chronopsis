import { Component, OnInit, HostListener } from '@angular/core';
import { Label } from './label'; // Adjust the path based on your project structure
import { TimelineDataService, EventData} from './timeline-data.service';
import { catchError, map, min } from 'rxjs/operators';
import { EMPTY } from 'rxjs';
import { rescale, scaleAndShift } from './timeline.utils';

// Class for a timeline that can be zoomed and panned. 
@Component({
  selector: 'app-timeline',
  templateUrl: './timeline.component.html',
  styleUrls: ['./timeline.component.css'],
})
export class TimelineComponent implements OnInit {
  private timelineData: EventData[] = [];
  private labels: Label[] = [];
  private zoomFactor = 0.02;
  private isDragging = false;
  private isPinching = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragPrevX = 0;
  private dragPrevY = 0;
  private pinchPrevX = 0;
  private pinchPrevY = 0;
  private leftPixel = 0;
  private rightPixel = 0;
  private timelineY = 0;
  private labelBase = 0;
  private minYear = 0;
  private maxYear = 0;
  private minDownloadedYear = 0;
  private maxDownloadedYear = 0;
  public currentEvent = {} as EventData;
  private overlayWidth = 33; // percentage
  private isResizing = false;
  private isAnimating = false;
  private animationFrameId: number | null = null;

  private canvas!: HTMLCanvasElement; // Canvas reference

  constructor(private timelineDataService: TimelineDataService) {}

  ngOnInit(): void {
    this.setupCanvas();

    this.leftPixel = -200;
    this.rightPixel = this.canvas.width + 200;
    this.timelineY = this.canvas.height - 115;
    this.labelBase = this.timelineY - 5;
    this.minYear = 1800;
    this.maxYear = 1900;

    this.updateTimelineData();
    this.startAnimationLoop();
  }

  get getTimelineData(): any[] {
    return this.timelineData;
  }

  private updateTimelineData() {
    this.updateTimelineDataAll();
    // this.updateTimelineDataSelective();
  }

  private updateTimelineDataAll() {
    if (this.labels.length > 0) return;
    const ctx = this.canvas.getContext('2d') as CanvasRenderingContext2D;
    this.timelineDataService
      .getAllEvents()
      .pipe(
        catchError((error) => {
          console.error(error);
          return EMPTY; // Returning an empty observable to swallow the error
        })
      )
      .subscribe((x) => {
        this.timelineData = x;
        this.labels = x.map((event: EventData) => {
          return new Label(event, ctx);
        }).sort((a, b) => {
          // Sort once on load with stable tiebreakers
          const importanceDiff = b.importance - a.importance;
          if (importanceDiff !== 0) return importanceDiff;
          // Year tiebreaker
          const yearDiff = a.year - b.year;
          if (yearDiff !== 0) return yearDiff;
          // Final tiebreaker: alphabetical by title for absolute stability
          const aData = a['data'] as any;
          const bData = b['data'] as any;
          const aTitle = aData.title || aData.description || '';
          const bTitle = bData.title || bData.description || '';
          return aTitle.localeCompare(bTitle);
        });
        console.log("There are %d labels", this.labels.length);
        this.startAnimationLoop();
      });
  }

  private updateTimelineDataSelective() {
    const duration = this.maxYear - this.minYear;
    const padding = duration * 3;
    const threshold = duration / 2;
    console.log("updateTimelineData");
    if (this.minYear - threshold > this.minDownloadedYear && this.maxYear + threshold < this.maxDownloadedYear) return;
    const ctx = this.canvas.getContext('2d') as CanvasRenderingContext2D;
    let beginYear = this.minYear - padding;
    let endYear = this.maxYear + padding;
    this.timelineDataService
      .getEvents(beginYear, endYear, 1000)
      .pipe(
        catchError((error) => {
          console.error(error);
          return EMPTY; // Returning an empty observable to swallow the error
        })
      )
      .subscribe((x) => {
        this.timelineData = x;
        this.labels = x.map((event: EventData) => {
          return new Label(event, ctx);
        });
        console.log("Now %d entries", this.labels.length);
        this.startAnimationLoop();
      });
      this.minDownloadedYear = beginYear;
      this.maxDownloadedYear = endYear;
  }

  private setupCanvas() {
    this.canvas = document.getElementById(
      'timelineCanvas'
    ) as HTMLCanvasElement;
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    let overlay = document.getElementById('overlay');
  }

  private drawTimeline() {
    const ctx = this.canvas.getContext('2d') as CanvasRenderingContext2D;

    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;

    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    const drawBand = (
      startX: number,
      width: number,
      year: string,
      color: string
    ) => {
      ctx.fillStyle = color;
      let widthInPixels = rescale(
        width,
        this.minYear,
        this.maxYear,
        this.leftPixel,
        this.rightPixel
      );
      ctx.fillRect(startX, 0, widthInPixels, this.canvas.height);
    };

    const printYear = (startX: number, width: number, year: string) => {
      ctx.save();
      ctx.fillStyle = 'black';
      ctx.textAlign = 'start';
      ctx.font = '24px Garamond';
      ctx.fillText(year, startX + 5, this.timelineY - 5);
      ctx.restore();
    };

    let candidateBandwidths = [100, 50, 25, 10, 5, 2];

    let bandWidth = candidateBandwidths.find((x) => {
      let b = (this.maxYear - this.minYear) / x > 4;
      return b;
    });
    if (!bandWidth) bandWidth = 2;

    const firstBandStart = Math.floor(this.minYear / bandWidth);
    const lastBandEnd = Math.floor(this.maxYear / bandWidth) + 1;

    for (let i = firstBandStart; i < lastBandEnd; i++) {
      const startX = this.pixelFromYear(i * bandWidth);
      const year = (i * bandWidth).toString();
      const color = i % 2 === 0 ? 'lightCyan' : 'white';
      drawBand(startX, bandWidth, year, color);
    }

    // Virtual window: add buffer to visible range for smoother panning
    const yearRange = this.maxYear - this.minYear;
    const buffer = yearRange * 0.5; // 50% buffer on each side
    const bufferMinYear = this.minYear - buffer;
    const bufferMaxYear = this.maxYear + buffer;

    // Filter to labels in buffered range and sort by importance
    // Use stable sort: importance first, then year as tiebreaker
    const bufferedLabels = this.labels
      .filter(label => label.year >= bufferMinYear && label.year <= bufferMaxYear)
      .sort((a, b) => {
        const importanceDiff = b.importance - a.importance;
        if (importanceDiff !== 0) return importanceDiff;
        // Year tiebreaker
        const yearDiff = a.year - b.year;
        if (yearDiff !== 0) return yearDiff;
        // Final tiebreaker: alphabetical by title for absolute stability
        const aData = a['data'] as any;
        const bData = b['data'] as any;
        const aTitle = aData.title || aData.description || '';
        const bTitle = bData.title || bData.description || '';
        return aTitle.localeCompare(bTitle);
      });

    // Update X position for ALL labels (not just buffered)
    this.labels.forEach((label) => {
      label.setX(this.minYear, this.maxYear, this.leftPixel, this.rightPixel);
    });

    // Initialize height manager for this zoom level
    // Use the actual pixel range, not canvas width
    const pixelRange = this.rightPixel - this.leftPixel;
    const heightManager = new LabelHeightManager(pixelRange);

    // Calculate Y position for buffered labels only (for performance)
    bufferedLabels.forEach((label) => {
      // Normalize x-coordinates relative to leftPixel and round to integers
      const x0 = Math.round(label.x - label.width / 2 - this.leftPixel);
      const x1 = Math.round(label.x + label.width / 2 - this.leftPixel);
      const y = heightManager.getLabelY(x0, x1, label.height);
      label.y = this.labelBase - y;
    });

    // Draw all visible labels
    // Account for label width: a label is visible if any part of it overlaps the visible pixel area
    const minPixel = this.pixelFromYear(this.minYear);
    const maxPixel = this.pixelFromYear(this.maxYear);

    this.labels.forEach((label) => {
      // Check if label overlaps with visible area (considering its width)
      const labelLeft = label.x - label.width / 2;
      const labelRight = label.x + label.width / 2;
      const isVisible = labelRight >= minPixel && labelLeft <= maxPixel;

      if (isVisible) {
        label.smoothY(0.2);  // Smoothly animate toward target position
        label.draw();
      } else {
        label.snapY();  // Keep off-screen labels in sync so they don't slide when entering view
      }
    });

    // This is separated from the color band rendering because we want the years to be on top
    for (let i = firstBandStart; i < lastBandEnd; i++) {
      const startX = this.pixelFromYear(i * bandWidth);
      const year = (i * bandWidth).toString();
      printYear(startX, bandWidth, year);
    }
  }

  // fixLabelCoords() {
  //   labelTable = new LabelTable;
  //   this.labels.forEach()
  //   // Assume already sorted
  //   // Set y values for all labels using new code from label.ts
  // }

  startDrag(x: number, y: number) {
    this.isDragging = true;
    this.dragPrevX = this.dragStartX = x;
    this.dragPrevY = this.dragStartY = y;
  }

  startPinch(x1: number, y1: number, x2: number, y2: number) {
    this.isPinching = true;
    this.dragPrevX = x1;
    this.dragPrevY = y1;
    this.pinchPrevX = x1;
    this.pinchPrevY = y1;
  }

  @HostListener('touchstart', ['$event'])
  onTouchStart(event: TouchEvent) {
    if (event.touches.length === 1) {
      const touch = event.touches[0];
      this.startDrag(touch.clientX, touch.clientY);
    }
  }

  @HostListener('mousedown', ['$event'])
  onMouseDown(event: MouseEvent) {
    this.startDrag(event.clientX, event.clientY);
    this.canvas.classList.add('hand-cursor');
  }

  panTimeline(x: number, y: number)
  {
    const deltaX = x - this.dragPrevX;
    const deltaY = y - this.dragPrevY;
    this.dragPrevX = x;
    this.dragPrevY = y;

    // Panning changes the range of visible years; handle that.
    const deltaYear = rescale(
      deltaX,
      this.leftPixel,
      this.rightPixel,
      this.minYear,
      this.maxYear
    );
    this.minYear -= deltaYear;
    this.maxYear -= deltaYear;

    this.labelBase += deltaY;

    // Redraw the timeline with the updated visible portion
    this.startAnimationLoop();
    this.updateTimelineData();
  }

  @HostListener('touchmove', ['$event'])
  onTouchMove(event: TouchEvent) {
    event.preventDefault();
    if (this.isDragging && event.touches.length === 1) {
      const touch = event.touches[0];
      this.panTimeline(touch.clientX, touch.clientY);
    }
    if (this.isPinching && event.touches.length === 2) {
      const touch1 = event.touches[0];
      const touch2 = event.touches[1];
      // some math must be done
    }
  }

  @HostListener('document:mousemove', ['$event'])
  onDocumentMouseMove(event: MouseEvent) {
    // Handle overlay resizing at document level (so it works even when mouse is over iframe)
    if (this.isResizing) {
      event.preventDefault();
      const newWidth = (event.clientX / window.innerWidth) * 100;
      this.overlayWidth = Math.max(15, Math.min(80, newWidth)); // Clamp 15-80%
      const overlay = document.getElementById('overlay');
      if (overlay) {
        overlay.style.width = `${this.overlayWidth}%`;
      }
      return;
    }
  }

  @HostListener('mousemove', ['$event'])
  onMouseMove(event: MouseEvent) {
    // Handle timeline panning and hover (only when not resizing)
    if (this.isResizing) {
      return; // Resize handled by document listener
    }

    if (this.isDragging) {
      this.panTimeline(event.clientX, event.clientY);
    } else {
      this.labels.forEach((label: Label) =>
        label.setMouseover(event.clientX, event.clientY)
      );
      this.drawTimeline();
    }
  }

  dragDistSq(event: MouseEvent): number {
    const dx = event.clientX - this.dragStartX;
    const dy = event.clientY - this.dragStartY;
    return dx ** 2 + dy ** 2;
  }

  @HostListener('document:mouseup', ['$event'])
  onDocumentMouseUp(event: MouseEvent) {
    // Stop resizing at document level
    if (this.isResizing) {
      this.isResizing = false;
      // Re-enable pointer events on overlay content
      const overlayContent = document.getElementById('overlayContent');
      if (overlayContent) {
        overlayContent.style.pointerEvents = 'auto';
      }
      event.preventDefault();
      return;
    }
  }

  @HostListener('mouseup', ['$event'])
  @HostListener('mouseleave', ['$event'])
  onMouseUp(event: MouseEvent) {
    this.isDragging = false;
    this.canvas.classList.remove('hand-cursor');
    // Manually detect a click as opposed to a drag
    const clickThreshSq = 1.0;
    if (this.dragDistSq(event) < clickThreshSq) {
      if (
        !this.labels.some((label) =>
          label.openPageIfClicked(event.clientX, event.clientY)
        )
      ) {
        let overlay = document.getElementById('overlay');
        if (overlay) overlay.style.display = 'none';
      }
    }
  }

  @HostListener('wheel', ['$event'])
  onMouseWheel(event: WheelEvent) {
    // Scrolling up --> zooming in --> min and max years closer together
    const zoomMultiplier =
      event.deltaY < 0 ? -this.zoomFactor : this.zoomFactor;
    const wheelStartYear = this.yearFromPixel(event.clientX);

    this.minYear += zoomMultiplier * (wheelStartYear - this.minYear);
    this.maxYear += zoomMultiplier * (wheelStartYear - this.maxYear);

    this.startAnimationLoop();
    this.updateTimelineData();
    return false;
  }

  @HostListener('document:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      this.closeOverlay();
    }
  }

  closeOverlay() {
    let overlay = document.getElementById('overlay');
    if (overlay) overlay.style.display = 'none';
  }

  // Start continuous animation loop for smooth label transitions
  private startAnimationLoop() {
    if (this.isAnimating) return; // Already animating
    this.isAnimating = true;
    this.animate();
  }

  private animate() {
    this.drawTimeline();

    // Check if any labels are still animating (not at their target position)
    const stillAnimating = this.labels.some(label => {
      const diff = Math.abs(label.y - (label as any)._displayY);
      return diff > 0.5; // Consider settled if within 0.5 pixels
    });

    if (stillAnimating) {
      // Schedule next frame
      this.animationFrameId = requestAnimationFrame(() => this.animate());
    } else {
      // Animation complete
      this.isAnimating = false;
      this.animationFrameId = null;
    }
  }

  startResize(event: MouseEvent) {
    this.isResizing = true;
    event.preventDefault();
    event.stopPropagation();

    // Disable pointer events on overlay content during resize
    // This prevents the iframe from stealing mouse events
    const overlayContent = document.getElementById('overlayContent');
    if (overlayContent) {
      overlayContent.style.pointerEvents = 'none';
    }
  }

  private yearFromPixel(xInPixels: number): number {
    return scaleAndShift(
      xInPixels,
      this.leftPixel,
      this.rightPixel,
      this.minYear,
      this.maxYear
    );
  }

  private pixelFromYear(year: number): number {
    return scaleAndShift(
      year,
      this.minYear,
      this.maxYear,
      this.leftPixel,
      this.rightPixel
    );
  }
}

class HeightSeg {
  constructor(
  public x0: number = 0,
  public x1: number = 0,
  public y: number = 0) {}
}

class LabelTable {
  private timelineData: EventData[] = [];
  private labels: Label[] = [];
  private minCanvasYear: number;
  private minYear: number;
  private maxYear: number;
  private maxX: number; // Represents the scaled maximum x-coordinate based on the maxYear
  private scale: number;

  constructor(
      minYear: number,
      maxYear: number,
      minCanvasYear: number,
      maxCanvasYear: number,
      leftPixel: number,
      rightPixel: number,
      private timelineDataService: TimelineDataService
  ) {
      this.minCanvasYear = minCanvasYear;
      this.minYear = minYear;
      this.maxYear = maxYear;

      // Calculate scale based on the difference in canvas year range and year range
      this.scale = (rightPixel - leftPixel) / (maxCanvasYear - minCanvasYear);

      // Calculate minX and maxX using the scale factor
      let origMinX = (minYear - minCanvasYear) * this.scale + leftPixel;
      this.maxX = (maxYear - minCanvasYear) * this.scale + leftPixel - origMinX;

  }

  private updateLabelSizes(ctx: CanvasRenderingContext2D) {
    this.labels.sort((a:Label, b:Label) => {
      return (b.importance - a.importance);
    });
    
    let labelHeightManager = new LabelHeightManager(this.maxX);
    this.labels.forEach((label: Label) => {
      label.x = (label.year - this.minCanvasYear) * this.scale;
      label.width
    })
  }

  private updateTimelineData(ctx: CanvasRenderingContext2D) {
    if (this.labels.length > 0) return;
    this.timelineDataService
      .getAllEvents()
      .pipe(
        catchError((error) => {
          console.error(error);
          return EMPTY; // Returning an empty observable to swallow the error
        })
      )
      .subscribe((x) => {
        this.timelineData = x;
        this.labels = x.map((event: EventData) => {
          return new Label(event, ctx);
        }).sort((a:Label, b:Label) => {
          return (b.importance - a.importance);
        });
        // Incomplete .map() commented out:
        // .map((label: Label) => {
        //
        // });
        console.log("There are %d labels", this.labels.length);
      });
  }
}

class LabelHeightManager {
  public yVals: HeightSeg[][] = [];
  static numBins = 1000;
  private xMax: number = 0;
  private yMax: number = 0;
  private binSize = 0;

  constructor(xMax: number) {
    this.xMax = xMax;
    this.binSize = xMax / LabelHeightManager.numBins;
    // Initialize bins as empty arrays
    this.yVals = Array(LabelHeightManager.numBins).fill(null).map(() => []);
  }

  bin(x: number) : number {
    const binIndex = Math.floor(LabelHeightManager.numBins * x / this.xMax);
    // Clamp to valid range
    return Math.max(0, Math.min(LabelHeightManager.numBins - 1, binIndex));
  }

  getLabelY(x0: number, x1: number, labelHeight: number): number {
    const bin0 = this.bin(x0);
    const bin1 = this.bin(x1);

    // Find max y across all overlapping bins
    const yMaxThisBin = (heightSegs: HeightSeg[], init: number): number => {
      return heightSegs
        .filter((segment: HeightSeg) => {
          return x0 <= segment.x1 && segment.x0 <= x1;
        })
        .reduce((accumulator, b) => Math.max(accumulator, b.y), init);
    };

    let yMax = this.yMax;
    for (let binIdx = bin0; binIdx <= bin1; binIdx++) {
      yMax = yMaxThisBin(this.yVals[binIdx], yMax);
    }

    const newY = yMax + labelHeight;
    const heightSeg = new HeightSeg(x0, x1, newY);

    // Update bins in place (not copies!)
    for (let binIdx = bin0; binIdx <= bin1; binIdx++) {
      let bin = this.yVals[binIdx];

      if (binIdx === bin0 || binIdx === bin1) {
        // Edge bins: split overlapping segments
        for (let i = bin.length - 1; i >= 0; i--) {
          const segment = bin[i];
          if (x1 < segment.x0 || segment.x1 < x0) continue;
          if (segment.x0 < x0) {
            bin.push(new HeightSeg(segment.x0, x0, segment.y));
          }
          if (x1 < segment.x1) {
            bin.push(new HeightSeg(x1, segment.x1, segment.y));
          }
          bin.splice(i, 1);
        }
      } else {
        // Middle bins: completely covered, replace all segments
        bin.length = 0;
      }
      bin.push(heightSeg);
    }
    return yMax;
  }
}